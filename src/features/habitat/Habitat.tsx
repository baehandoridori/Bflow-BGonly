import './habitat.css';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type MutableRefObject } from 'react';
import type { TerraceSelection } from '../office/render/terraceWeather';
import { keepTabInside } from '../office/ui/OfficeBoardPanel';
import {
  ArrowLeft, Check, Footprints, HelpCircle, Maximize, Minimize, Minus, MonitorPlay, Pause, Play, Plus,
  Settings, Tags, Undo2, User, Users,
} from 'lucide-react';
import type { Action, Tool } from './types';
import { Session } from './session';
import { officeRepo, previewRepo } from './repository';
import aquarium, { advice, isLandscaping, type Advice, type Tank, MAX_FISH } from './aquarium/model';
import { inCell, originalKelp, hasKelp, ROWS, rowName, floorY } from './aquarium/floor';
import FishPainter from './aquarium/FishPainter';
import FishBook, { FishStatus } from './aquarium/FishBook';
import { previewVisitor } from './aquarium/visitors';
import aquariumStage from './aquarium/stage';
import { TankLighting, useTankLighting, type TankLightingState } from './aquarium/TankLighting';
import type { RoomLights } from './aquarium/illumination';
import { readTankTheme, saveTankTheme, type TankTheme } from './aquarium/themes';
import { ThemePicker } from './aquarium/ThemePicker';
import { TankIcon } from './aquarium/TankIcon';

interface Place {
  userId: string;
  name: string;
  preview: boolean;
  onExit?: () => void;
  lights?: RoomLights | null;
  together?: boolean;
  onTeamChange?: (team: boolean) => void;
  /** 내 캐릭터의 동작 1~4 를 한다(유리에 비친 내 모습도 그 동작을 한다). 할 수 없으면 까닭을 돌려준다. */
  onMotion?: (slot: number) => string | null;
  /** 내 캐릭터의 표정을 바꾼다(0 은 기본). 할 수 없으면 까닭을 돌려준다. */
  onFace?: (n: number) => string | null;
  WalkPanel?: ComponentType<{onClose:()=>void; minutes?:number; weather?:TerraceSelection['weather'];
    school:MutableRefObject<Tank['fish']|undefined>}>;
  startWalking?: boolean;
}

export default function Habitat(place: Place) {
  const [team, chooseTeam] = useState(place.together ?? !!place.onExit);
  const setTeam = (next:boolean) => {
    if (team === next) return;
    chooseTeam(next);
    place.onTeamChange?.(next);
  };
  const [theme, setTheme] = useState(() => readTankTheme(place.userId));
  useLayoutEffect(()=>setTheme(readTankTheme(place.userId)),[place.userId]);
  const [walking, setWalking] = useState(!!place.startWalking);
  const WalkPanel = place.preview && !place.onExit ? place.WalkPanel : undefined;
  const school = useRef<Tank['fish']>();
  const split = !!WalkPanel && walking;
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => setFull(false));
    else if (full) setFull(false);
    else if (root.current?.requestFullscreen) void root.current.requestFullscreen().catch(() => setFull(true));
    else setFull(true);
  };
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  const lighting = useTankLighting(place.userId, place.lights);
  const props = { ...place, team, full, toggle, setTeam, split, setWalking, lighting, theme, setTheme };
  return <div ref={root} className={'hab-shell' + (full ? ' hab-full' : '')} data-split={split}
    role={place.onExit ? 'dialog' : 'main'} aria-modal={place.onExit ? true : undefined} aria-label="사무실 수족관"
    onKeyDown={ev => {
      if (place.onExit && ev.key === 'Tab' && !ev.currentTarget.querySelector('dialog[open]')) {
        keepTabInside(ev.nativeEvent, ev.currentTarget.querySelector<HTMLElement>('.hab-shade aside') ?? ev.currentTarget);
      }
    }}>
    {split && <WalkPanel school={school} onClose={()=>setWalking(false)} minutes={lighting.light.minutes} weather={lighting.light.weather}/>}
    <section aria-label="수조" className="habitat" data-kind="aquarium">
      <Board key={team ? 'shared' : 'practice'} {...props} WalkPanel={WalkPanel} school={split ? school : undefined} />
    </section>
  </div>;
}

interface BoardProps extends Place {
  school?: MutableRefObject<Tank['fish']|undefined>;
  team: boolean;
  split: boolean;
  lighting: TankLightingState;
  theme: TankTheme;
  setTheme: (theme:TankTheme) => void;
  setWalking: (open:boolean) => void;
  setTeam: (on:boolean) => void;
  full: boolean;
  toggle: () => void;
}

/** 수조 아래 서랍의 묶음. 하는 일이 같은 것끼리 이름을 붙여 둔다 — 무엇을 하고 싶은지만 알면 어느 서랍인지 보이게. */
const drawers = [
  { name:'구경', ids:['inspect','tap'] },
  { name:'돌보기', ids:['feed','clean','replace'] },
  { name:'장치', ids:['pump','filter','lamp'] },
  { name:'물고기', ids:['book','adopt','paint'] },
  { name:'꾸미기', ids:['deco','theme'] },
];
/** 꾸미는 동안에는 같은 자리의 서랍이 장식으로 바뀐다. */
const decoDrawers = [
  { name:'심기', ids:['plant','kelp','coral'] },
  { name:'놓기', ids:['arch','terrace','vent','lantern','study'] },
  { name:'정리', ids:['erase','edge'] },
];
type Entry = { id:string; label:string; hint:string; active?:boolean; states?:readonly [string,string]; note?:string; disabled?:boolean; tool?:Tool };

const gaugeTips: Record<string,string> = {
  산소:'줄어들면 산소 공급기를 켜거나 물을 갈아 주세요',
  '물 맑기':'줄어들면 여과기를 켜거나 청소해 주세요',
  배부름:'줄어들면 먹이를 주세요. 너무 많이 주면 물이 탁해져요',
};

function Board(props: BoardProps) {
  const { preview, team, name, userId, onExit, onMotion, onFace, setTeam, full, toggle } = props;
  const officePreview = preview && !!onExit;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [session, setSession] = useState<Session<Tank>>();
  const [failure, setFailure] = useState('');
  const [attempt, retry] = useState(0);
  const [panel, setPanel] = useState<'settings'|'help'|'book'|'paint'|'adopt'|'theme'>();
  const [waking,wake] = useState(false);
  const fade = useRef<ReturnType<typeof setTimeout>>();
  useEffect(()=>()=>clearTimeout(fade.current),[]);
  function reveal() {
    wake(true);
    clearTimeout(fade.current);
    fade.current=setTimeout(()=>wake(false),1800);
  }
  const [hover, hoverTool] = useState('');
  const [, paint] = useState(0);
  const refresh = () => paint(n => n + 1);

  useLayoutEffect(() => {
    let live = true;
    const repo = team ? (preview ? previewRepo('aquarium', name) : officeRepo('aquarium', userId)) : undefined;
    const s = new Session(aquarium, 'aquarium', userId, repo, () => { if (live) refresh(); }, officePreview);
    setSession(s);
    try {
      const close = s.attach(canvas.current!, aquariumStage, setFailure, preview);
      return () => { live = false; close(); };
    } catch (reason) {
      setFailure('수조 그림을 열 수 없어요. 앱을 다시 켜도 그대로면 한솔에게 알려 주세요.');
      console.error(reason);
    }
  }, [preview, name, userId, team, attempt, officePreview]);

  // 열거나 수조를 바꾸면 포커스는 무대에 둔다. '사무실로' 단추에 두면 Space 한 번에 사무실로 나가 버린다.
  useEffect(() => { if (onExit) canvas.current?.focus({preventScroll:true}); }, [!!onExit, attempt]);
  const {light:tankLight} = props.lighting;
  useLayoutEffect(()=>{
    if (!session) return;
    session.view.tankLight=tankLight;
    session.view.tankTheme=props.theme;
  },[session,tankLight,props.theme]);

  const tools = session?.tools ?? [];
  const view = session?.view;
  const lens = view?.tankCamera;
  const tank = session?.world?.state;
  useLayoutEffect(()=>{
    const {school}=props;
    if (!school) return;
    school.current=tank?.fish;
    return ()=>{school.current=undefined;};
  },[props.school,tank?.fish]);
  const shared = session?.team;
  const addingFish = shared?.addingFish;
  const confirmedSerial = shared?.confirmedSerial;
  const previousSerial = useRef<number>();
  useLayoutEffect(() => {
    if (lens && previousSerial.current !== undefined && lens.follow > previousSerial.current) lens.reset();
    previousSerial.current = confirmedSerial;
  }, [tank, lens, confirmedSerial]);
  const following = lens?.follow ? tank?.fish.find(f=>f.id===lens.follow) : undefined;
  const cinema = (on:boolean) => {
    if(!lens) return;
    lens.cinema=on;
    if(on && lens.follow) lens.reset();
    if(on) reveal();
    refresh();
    canvas.current?.focus({preventScroll:true});
  };
  const watch = (id:number) => {
    session?.select('inspect');
    lens?.track(id);
    setPanel(undefined);
  };
  function updateFish(action:Action) {
    if (!session || !tank || !lens) return;
    if (tank !== session.world?.state && action.id !== undefined &&
        confirmedSerial !== undefined && action.id > confirmedSerial) {
      session.tell('수조가 바뀌었어요. 물고기를 다시 선택해 주세요.');
      return;
    }
    const previous = tank.serial;
    session.act(action.tool === 'paint' ? {...action, artist:name, artistId:userId} : action);
    if(action.tool==='paint' || action.tool==='adopt') {
      if(tank.serial===previous) return;
      // A competing team adoption can change the new fish's serial on replay.
      // Keep the whole tank visible until the shared record is confirmed.
      if (team) lens.reset();
      else watch(tank.serial);
    }
    if(action.tool==='release' && action.id===lens.follow) lens.reset();
    if(action.name) lens.labels=true;
    setPanel(undefined);
  }

  const editing = !!view && !lens?.cinema && isLandscaping(view.tool);
  const entries: Entry[] = tools.map(tool => ({
    ...tool, tool, ...(tool.active === undefined ? {} : { states:['켜짐','꺼짐'] as const }),
    ...(tool.id === 'adopt' && tool.disabled ? { hint:'수조가 가득 찼어요. 내 물고기에서 한 마리를 바다로 보내면 자리가 나요' } : {}),
  }));
  if (tank) entries.push(
    {id:'book',label:'내 물고기',note:String(tank.fish.length),disabled:addingFish,
      hint:addingFish ? '새 식구를 저장하고 있어요. 잠시 뒤에 열어 주세요' : '이름을 지어 주고, 얼마나 자랐는지 보고, 한 마리를 따라가요'},
    {id:'paint',label:'그려 넣기',hint:'물고기를 직접 그려서 풀어 줘요. 그린 사람이 수조 앞에 오면 알아보고 반겨요'},
    {id:'deco',label:'장식 놓기',note:tank.decor.length+'/12',hint:'해초 · 바위 · 등불을 골라 바닥에 놓아요'},
    {id:'theme',label:'풍경 바꾸기',hint:'뒤로 보이는 바다 풍경을 골라요. 내 화면에만 적용돼요'},
    {id:'edge',label:'양쪽 해초',active:tank.clearedKelp!==63,states:['심음','치움'],
      hint:'양쪽 끝에 처음부터 있던 긴 해초를 한 번에 치우거나 되살려요'},
  );
  const entry = (id:string) => entries.find(e => e.id === id);
  const shelf = editing ? decoDrawers : drawers;
  const order = shelf.flatMap(d => d.ids);

  function finishFloor() {
    if(!session)return;
    session.view.floorRow=undefined;
    session.select('inspect');
  }
  const choose = (id:string) => {
    const pick = entry(id);
    if (!session || !pick) return;
    if (pick.disabled) { session.tell(pick.hint); return; }
    if (id==='edge') { session.act({tool:'edgeKelp',value:pick.active?0:1}); return; }
    if (editing && !isLandscaping(id)) finishFloor();
    if (id==='deco') { session.select('plant'); return; }
    if (id==='paint'||id==='adopt'||id==='book'||id==='theme') { setPanel(id); return; }
    if (pick.tool?.immediate) session.act({ tool:id, value: pick.active === undefined ? undefined : Number(!pick.active) });
    else session.select(id);
  };
  function speed(n: number) {
    if (!session || team) return;
    session.view.speed = n;
    refresh();
  }
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented) return;
      // 내 동작(Ctrl+1~4)은 할 수 없을 때도 여기서 멈춘다. 흘려보내면 앱의 화면 이동 단축키가 되어 사무실에서 나가 버린다.
      if (onMotion && ev.ctrlKey && !ev.shiftKey && !ev.altKey && !ev.metaKey && /^(Digit|Numpad)[1-4]$/.test(ev.code)) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.repeat || panel || !session || isLandscaping(session.view.tool)) return;
        const why = onMotion(Number(ev.code.slice(-1)));
        if (why) session.tell(why);
        return;
      }
      if (onFace && ev.altKey && !ev.ctrlKey && !ev.shiftKey && !ev.metaKey && /^Digit[0-9]$/.test(ev.code)) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.repeat || panel || !session || isLandscaping(session.view.tool)) return;
        const why = onFace(Number(ev.code.slice(-1)));
        if (why) session.tell(why);
        return;
      }
      if (ev.isComposing || ev.repeat || ev.altKey || !session) return;
      if (panel==='paint' || panel==='book' || panel==='adopt' || panel==='theme' || ev.target instanceof HTMLInputElement) return;
      if (!panel && lens && !ev.ctrlKey && !ev.metaKey && (ev.code==='KeyH'||(ev.key==='Escape' && lens.cinema))) cinema(!lens.cinema);
      else if (ev.key === 'Escape') {
        // 한 번에 한 단계만 뒤로: 열린 것 → 꾸미기 → 쥔 도구 → 따라가던 물고기 → 크게 보기 → 사무실로.
        if (panel) setPanel(undefined);
        else if (canvas.current?.closest('.habitat')?.querySelector('.tank-clock-panel')) return;
        else if (isLandscaping(session.view.tool)) finishFloor();
        else if (session.view.tool !== 'inspect') session.select('inspect');
        else if (lens?.follow) { lens.reset(); refresh(); }
        else if (full && !document.fullscreenElement) toggle();
        else if (!full && onExit) onExit();
        else return;
      } else if (panel || (lens?.cinema && ev.code!=='KeyF')) return;
      else if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ' && !team) session.undo();
      else if (ev.ctrlKey || ev.metaKey) return;
      else if (ev.code === 'KeyF') toggle();
      else if (ev.code === 'Space' && !team && !(ev.target instanceof HTMLButtonElement && ev.target.matches(':focus-visible'))) speed(session.view.speed ? 0 : 1);
      else if (/^[1-9]$/.test(ev.key) && order[Number(ev.key)-1]) choose(order[Number(ev.key)-1]);
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const cell=view?.floorCell;
  const here=cell && tank ? tank.decor[inCell(tank,cell)]?.kind ?? (hasKelp(tank,originalKelp(cell))?'kelp':undefined) : undefined;
  const item=entry(here==='lamp'?'lantern':here ?? '')?.label;
  const hint = entry(hover) ?? entry(view?.tool ?? '');
  const warn = session?.warning || shared?.error;
  const feedback = shared?.notice || session?.feedback;
  const ready = session?.world && !failure;
  const gauges = (session?.stats ?? []).filter(s => gaugeTips[s.label]);
  const tip: Advice | undefined = tank && (shared?.resting
    ? {text:'한동안 아무도 돌보지 않아 수조가 쉬고 있어요',fix:{tool:'tap',label:'톡톡 깨우기'}} : advice(tank));
  const saved = shared?.dirty ? '저장하는 중…' : shared?.record ? shared.record.editor + ' 님이 마지막으로 돌봤어요' : '';
  const holding = !editing && view && view.tool !== 'inspect' ? entry(view.tool) : undefined;
  // 안내 한 줄. 둘러볼 때는 왼쪽 아래(사무실과 같은 자리), 꾸밀 때는 놓을 자리 표시 바로 아래에 둔다.
  const note = <p className="tank-hint" data-feedback={!!feedback}>
    {session?.temporary && <button title="다른 창의 연습 수조를 지키려고 이 창은 저장하지 않아요. 그 창을 닫고 눌러 주세요." onClick={() => retry(i=>i+1)}>저장 안 되는 창 · 다시 불러오기</button>}
    <span role="status">{feedback}</span>
    {!feedback && hint && <span>{!editing && <b>{hint.label}</b>} {hint.hint}</span>}
    {holding && <button onClick={()=>session!.select('inspect')}>그만하기 <kbd>Esc</kbd></button>}
  </p>;
  return <>
    <div className="hab-stage" data-editing={editing} onPointerMove={lens?.cinema?reveal:undefined} onPointerDown={lens?.cinema?reveal:undefined}>
      <canvas key={attempt} ref={canvas} className="hab-canvas" aria-label="열대어 수족관" tabIndex={0} />
      {ready && lens?.cinema && <div className="tank-restore" data-awake={waking}>
        <button onClick={()=>cinema(false)} aria-label="감상 종료">메뉴 다시 보기 <kbd>H</kbd></button>
      </div>}
      {ready && editing && lens && lens.zoom===1 && ROWS.map(row=>
        <span key={row} className="hab-depth-row" aria-hidden="true" data-active={row===(cell?.row??view?.floorRow)}
          style={{top:floorY(row)*100+'%'}}>{rowName[row]}</span>)}
      {!lens?.cinema && <>
        <div className="tank-top">
          <div className="tank-row">
            {onExit && <button className="tank-btn" onClick={onExit} title="사무실로 돌아가기" aria-label="사무실로 돌아가기"><ArrowLeft/>사무실로</button>}
            <div className="tank-seg" role="group" aria-label="수조 고르기">
              <button aria-pressed={team} title="사무실 사람들이 함께 키우는 수조예요" onClick={() => setTeam(true)}><Users/>다 같이 수조</button>
              <button aria-pressed={!team} title="이 PC에만 있는 내 수조예요. 마음껏 시험해 보세요" onClick={() => setTeam(false)}><User/>내 연습 수조</button>
            </div>
          </div>
          {ready && <div className="tank-row">
            <TankLighting state={props.lighting}/>
            {team && saved && <span className="tank-saved">{saved}</span>}
          </div>}
        </div>
        <div className="tank-actions">
          {props.WalkPanel && !props.split && <button className="tank-btn" title="한쪽에서 걸으며 수조를 봐요" onClick={()=>props.setWalking(true)}><Footprints/>두 화면</button>}
          {preview && !onExit && !props.split && <button className="tank-btn" title="내가 수조 앞에 갔을 때의 모습을 시험해요" aria-label="사무실 산책" onClick={()=>previewVisitor(userId)}>산책</button>}
          {preview && !onExit && team && <a className="tank-btn" href={'#aquarium-team'+(userId==='demo' ? '-guest' : '')} target="_blank" rel="noopener noreferrer">테스트 창 열기</a>}
          <button className="tank-btn" title="메뉴를 숨기고 수조만 봐요 (H)" aria-label="감상하기" onClick={()=>cinema(true)}><MonitorPlay/><span>감상하기</span></button>
          <button className="tank-btn" title={full ? '원래 크기로 (F)' : '화면 가득 크게 봐요 (F)'} aria-label={full ? '작게 보기' : '크게 보기'} onClick={toggle}>{full ? <Minimize/> : <Maximize/>}<span>{full ? '작게 보기' : '크게 보기'}</span></button>
          <button className="tank-btn" aria-label="도움말" aria-expanded={panel==='help'} onClick={() => setPanel(panel==='help' ? undefined : 'help')}><HelpCircle/><span>도움말</span></button>
          <button className="tank-btn" aria-label="설정" aria-expanded={panel==='settings'} onClick={() => setPanel(panel==='settings' ? undefined : 'settings')}><Settings/><span>설정</span></button>
        </div>
      </>}
      {ready && editing && session && view && tank && <div className="tank-care">
        <div className="hab-floor" role="group" aria-label="놓을 자리">
          <strong>{entry(view.tool)?.label}</strong>
          <span>{cell ? rowName[cell.row]+'줄 '+(cell.col+1)+'번째 칸 · '+(item??'빈칸') : '바닥의 칸을 눌러 주세요'}</span>
          {view.tool==='terrace' && <div role="group" aria-label="바위 높이">높이
            {[1,2,3].map(n=><button key={n} aria-pressed={(view.floorLevel??2)===n}
              onClick={()=>{view.floorLevel=n;refresh();}}>{n}층</button>)}
          </div>}
          <div role="group" aria-label="줄 고정" title="줄을 정해 두면 물속을 눌러도 그 줄에 놓여요">줄 고정
            {ROWS.map(row=><button key={row} aria-pressed={view.floorRow===row} data-hover={cell?.row===row}
              onClick={()=>{view.floorRow=view.floorRow===row?undefined:row;refresh();}}>{rowName[row]}</button>)}
          </div>
        </div>
        {note}
      </div>}
      {ready && !lens?.cinema && !editing && <div className="tank-care">
        <div className="tank-gauges" role="group" aria-label="수조 상태">
          {gauges.map(s => <span key={s.label} className="tank-gauge" data-tone={s.tone} title={gaugeTips[s.label]}>
            {s.label} <i aria-hidden="true"><i style={{transform:`scaleX(${parseInt(s.value)/100})`}}/></i><b>{s.value}</b></span>)}
          <span className="tank-gauge" title="세 가지를 넉넉히 채워 두면 바닥의 조개에서 진주가 나와요">진주 <b>{tank?.pearls}개</b></span>
        </div>
        {tip && <div className="tank-tip" data-fix={!!tip.fix}>
          <span>{tip.text}</span>
          {tip.fix && <button onClick={()=>session.act({tool:tip.fix!.tool,value:tip.fix!.value,x:.5,y:.4})}>{tip.fix.label}</button>}
        </div>}
      </div>}
      {ready && !lens?.cinema && lens && view && <div className="tank-foot">
        <div className="tank-foot-left">
          {following && !addingFish && tank && <FishStatus tank={tank} fish={following} greeting={view.greetings?.some(p=>p.id===following.id && p.greeting)}
            edit={()=>setPanel('book')} close={()=>{lens.reset();refresh();}}/>}
          {!editing && note}
        </div>
        <div className="tank-quick">
          {!team && <div className="tank-pillbox" role="group" aria-label="연습 수조의 시간">
            <button title="되돌리기 (Ctrl+Z)" aria-label="되돌리기" disabled={!session?.canUndo} onClick={() => session?.undo()}><Undo2/></button>
            <button title={view.speed ? '잠깐 멈추기 (Space)' : '다시 움직이기 (Space)'} aria-label={view.speed ? '일시 정지' : '재생'} aria-pressed={view.speed===0} onClick={() => speed(view.speed ? 0 : 1)}>{view.speed ? <Pause/> : <Play/>}</button>
            {[1,4,16].map(n => <button key={n} title={n===1?'보통 빠르기':n+'배 빠르게'} aria-pressed={view.speed===n} onClick={() => speed(n)}>{n}배</button>)}
            <button title="30초 뒤로 건너뛰기" onClick={() => session?.skip()}>+30초</button>
          </div>}
          <div className="tank-pillbox" role="group" aria-label="보기">
            <button title="물고기 이름표 보이기" aria-label="이름표" aria-pressed={lens.labels} onClick={()=>{lens.labels=!lens.labels;refresh();}}><Tags/><span>이름표</span></button>
            <button title="멀리 보기" aria-label="축소" disabled={lens.zoom<=.68} onClick={()=>editing?lens.move(.8,.5,1):lens.move(.8)}><Minus/></button>
            <button className="tank-pct" title="처음 시점으로" aria-label="시점 복원" onClick={()=>{lens.reset();refresh();}}>{Math.round(lens.zoom*100)}%</button>
            <button title="가까이 보기" aria-label="확대" disabled={lens.zoom>=4} onClick={()=>editing?lens.move(1.25,.5,1):lens.move(1.25)}><Plus/></button>
          </div>
        </div>
      </div>}
      {!ready && !failure && !warn && <div className="hab-center">수족관을 불러오는 중…</div>}
      {(failure || warn) && <div className="hab-center" role="alert"><p>{failure || warn}</p>
        {failure ? <button onClick={() => { setFailure(''); retry(i => i+1); }}>수조 다시 열기</button>
          : shared ? <><button onClick={() => void shared.retry()}>다시 연결</button><button onClick={() => setTeam(false)}>내 연습 수조로</button></>
          : session?.broken && <button onClick={() => session.start(aquarium.presets[0].id)}>새 연습 수조</button>}
      </div>}
    </div>
    <div className="tank-desk" role="group" aria-label={editing ? '장식 고르기' : '수족관 도구'} data-night={tankLight.period==='night'} data-mode={editing?'deco':'care'}
      onPointerLeave={() => hoverTool('')}>
      {shelf.map(drawer => <div key={drawer.name} className="tank-drawer" role="group" aria-label={drawer.name} style={{flexGrow:drawer.ids.length}}>
        <b className="tank-plate" aria-hidden="true">{drawer.name}</b>
        {drawer.ids.map(id => {
          const e = entry(id), at = order.indexOf(id);
          if (!e) return <span key={id} className="tank-tile" aria-hidden="true"/>;
          return <button key={id} className="tank-tile" data-tool={id} title={e.hint} aria-disabled={e.disabled || undefined}
            aria-label={e.label}
            aria-pressed={e.active ?? (e.tool && !e.tool.immediate ? view?.tool===id : undefined)} data-switch={e.active !== undefined || undefined}
            onPointerEnter={() => hoverTool(id)} onFocus={ev => { if (ev.target.matches(':focus-visible')) hoverTool(id); }} onBlur={() => hoverTool('')}
            onClick={() => choose(id)}>
            {at<9 && <kbd aria-hidden="true">{at+1}</kbd>}
            <TankIcon id={id==='edge'?'kelp':id}/>
            <span><b>{e.label}</b>{(e.states || e.note) && <small>{e.states ? e.states[e.active?0:1] : e.note}</small>}</span>
          </button>;
        })}
      </div>)}
      {editing && <button className="tank-done" onClick={finishFloor} aria-label="꾸미기 마치기"><Check/>다 했어요<kbd aria-hidden="true">Esc</kbd></button>}
    </div>
    {panel==='theme' && <ThemePicker current={props.theme} close={()=>setPanel(undefined)} choose={theme=>{
      props.setTheme(theme);
      if (!saveTankTheme(userId,theme)) session?.tell('이 PC에 풍경을 저장하지 못해 지금만 적용돼요.');
      setPanel(undefined);
    }}/>}
    {tank && panel==='paint' && <FishPainter userId={userId} artist={name} full={tank.fish.length>=MAX_FISH}
      onClose={()=>setPanel(undefined)} onSubmit={(art,name)=>updateFish({tool:'paint',art,name,x:.5,y:.43})}/>}
    {tank && (panel==='adopt'||panel==='book') && <FishBook tank={tank} greetings={view?.greetings} adopt={panel==='adopt'} team={team}
      busy={!!shared?.dirty} confirmedSerial={confirmedSerial} close={()=>setPanel(undefined)} focus={lens?.follow ?? 0} watch={watch} update={updateFish}/>}
    {(panel==='settings'||panel==='help') && session && <div className="hab-shade" onClick={() => setPanel(undefined)}>
      <aside role="dialog" aria-label={panel==='settings'?'설정':'도움말'} onClick={ev => ev.stopPropagation()}>
        <header>{panel==='settings' ? '설정' : '도움말'}<button autoFocus onClick={() => setPanel(undefined)}>닫기</button></header>
        {panel === 'settings' ? <>
          <h3>도트 크기</h3>
          <div className="tank-seg">{['작게','보통','크게'].map((label,i) =>
            <button key={label} aria-pressed={view?.pixel===i+1} onClick={() => {session.view.pixel=i+1; refresh();}}>{label}</button>)}</div>
          <h3>연습해 보기</h3>
          {team ? <><p>수조가 위험할 때 어떻게 하는지 미리 해 볼 수 있어요. 다 같이 수조는 그대로 두고 내 연습 수조에서 해요.</p>
            <button className="hab-option" onClick={() => {setPanel(undefined);setTeam(false);}}><span>내 연습 수조로 가기</span></button></>
          : <>{aquarium.presets.map(p => <button key={p.id} className="hab-option" onClick={() => {session.start(p.id);setPanel(undefined);}}>
              <span>{p.label}</span>{p.hint}</button>)}
              <p>누르면 연습 수조가 그 상황으로 새로 시작해요. 아래쪽 되돌리기로 돌아올 수 있어요.</p></>}
        </> : <>
          <h3>처음이라면</h3>
          <ol>
            <li><TankIcon id="inspect" width={32} height={32}/><span>물고기를 눌러 보세요. 가까이 따라가며 이름과 기분을 보여 줘요.</span></li>
            <li><TankIcon id="feed" width={32} height={32}/><span>수조에 필요한 일이 생기면 위쪽 가운데에 <b>단추</b>가 떠요. 그것만 눌러도 잘 자라요.</span></li>
            <li><TankIcon id="coral" width={32} height={32}/><span><b>장식 놓기</b>를 누르면 아래 서랍이 장식으로 바뀌어요. 하나 골라 바닥의 칸을 누르면 놓여요.</span></li>
          </ol>
          <h3>둘러보기</h3>
          <p>마우스 휠로 가까이 · 멀리, 끌어서 옆으로 움직여요. 오른쪽 아래 숫자를 누르면 처음 시점으로 돌아와요.</p>
          <h3>물고기와 진주</h3>
          <p>산소 · 물 맑기 · 배부름을 넉넉히 지키면 바닥의 조개에서 진주가 나오고 새 식구가 태어나요. 직접 그린 물고기는 그린 사람이 수조 앞에 오면 하트로 반겨요.</p>
          <h3>수조 두 가지</h3>
          <p><b>다 같이 수조</b>는 {preview ? '같은 브라우저의 창끼리 나눠 봐요(미리보기라 서버에는 보내지 않아요)' : '사무실 사람들이 하나를 함께 돌봐요'}. 10분 동안 아무도 만지지 않으면 그대로 쉬니 물고기가 굶지 않아요.<br/>
            <b>내 연습 수조</b>는 이 PC에만 있고, 되돌리기와 빨리 감기를 쓸 수 있어요.</p>
          <h3>단축키</h3>
          <dl>
            <dt><kbd>1</kbd>~<kbd>9</kbd></dt><dd>아래 서랍을 왼쪽부터 차례로</dd>
            <dt><kbd>Esc</kbd></dt><dd>한 단계씩 뒤로, 마지막은 사무실로</dd>
            <dt><kbd>H</kbd></dt><dd>감상하기</dd>
            <dt><kbd>F</kbd></dt><dd>크게 보기</dd>
            <dt><kbd>Space</kbd></dt><dd>연습 수조 멈추기 · 움직이기</dd>
            {onMotion && <><dt><kbd>Ctrl</kbd> <kbd>1</kbd>~<kbd>4</kbd></dt><dd>내 캐릭터의 동작 하기 — 유리에 비친 모습도 따라 해요</dd></>}
            {onFace && <><dt><kbd>Alt</kbd> <kbd>1</kbd>~<kbd>9</kbd></dt><dd>내 캐릭터의 표정 바꾸기 — <kbd>Alt</kbd> <kbd>0</kbd>은 기본 표정이에요</dd></>}
            <dt><kbd>Ctrl</kbd> <kbd>Z</kbd></dt><dd>연습 수조 되돌리기</dd>
          </dl>
        </>}
      </aside>
    </div>}
  </>;
}
