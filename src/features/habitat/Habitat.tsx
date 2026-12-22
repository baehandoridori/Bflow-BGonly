import './habitat.css';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type MutableRefObject } from 'react';
import type { TerraceSelection } from '../office/render/terraceWeather';
import { keepTabInside } from '../office/ui/OfficeBoardPanel';
import {
  ArrowLeft, Check, ChevronDown, HelpCircle, Fish, FlaskConical, Image as ImageIcon,
  Maximize, Minimize, MousePointer2, Pause, Play, RotateCcw, Waves,
  Undo2, User, Users, X, Pencil, BookOpen, Minus, Plus, Tags, MonitorPlay, Footprints,
} from 'lucide-react';
import type { Action, Tool } from './types';
import { Session } from './session';
import { officeRepo, previewRepo } from './repository';
import aquarium, { isLandscaping, type Tank, MAX_FISH } from './aquarium/model';
import { inCell, originalKelp, hasKelp, ROWS, rowName, floorY } from './aquarium/floor';
import FishPainter from './aquarium/FishPainter';
import FishBook, { FishStatus } from './aquarium/FishBook';
import { previewVisitor } from './aquarium/visitors';
import aquariumStage from './aquarium/stage';
import { TankLighting, useTankLighting, type TankLightingState } from './aquarium/TankLighting';
import type { RoomLights } from './aquarium/illumination';
import { readTankTheme, saveTankTheme, type TankTheme } from './aquarium/themes';
import { ThemePicker } from './aquarium/ThemePicker';

interface Place {
  userId: string;
  name: string;
  preview: boolean;
  onExit?: () => void;
  lights?: RoomLights | null;
  together?: boolean;
  onTeamChange?: (team: boolean) => void;
  WalkPanel?: ComponentType<{onClose:()=>void; minutes?:number; weather?:TerraceSelection['weather'];
    school:MutableRefObject<Tank['fish']|undefined>}>;
  startWalking?: boolean;
}

const colors: Record<string,string> = {
  lamp:'#ffcc72', lantern:'#ffcc72', feed:'#ffbf83', inspect:'#adcefb', tap:'#83d7f6', pump:'#99dbff', filter:'#75e3ca',
  replace:'#6ac9ff', plant:'#84dd9e', kelp:'#4fe1b4', clean:'#e6c3fa', adopt:'#ffcf79', paint:'#ffacb4', book:'#97e1fc',
  arch:'#d3b395', terrace:'#a2dda7', coral:'#ffa0a0', vent:'#ffc27b', study:'#babaf6', erase:'#cccbdd',
};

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

function Board(props: BoardProps) {
  const { preview, team, name, userId, onExit, setTeam, full, toggle } = props;
  const officePreview = preview && !!onExit;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [session, setSession] = useState<Session<Tank>>();
  const [failure, setFailure] = useState('');
  const [attempt, retry] = useState(0);
  const [panel, setPanel] = useState<'test'|'help'|'book'|'paint'|'adopt'|'theme'>();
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
      setFailure('WebGL 2 화면을 열 수 없어요. 그래픽 가속을 켠 Chrome이나 Edge에서 다시 열어 주세요.');
      console.error(reason);
    }
  }, [preview, name, userId, team, attempt, officePreview]);

  const {light:tankLight} = props.lighting;
  useLayoutEffect(()=>{
    if (!session) return;
    session.view.tankLight=tankLight;
    session.view.tankTheme=props.theme;
  },[session,tankLight,props.theme]);

  const tools = session?.tools ?? [];
  const lens = session?.view.tankCamera;
  const tank = session?.world?.state;
  useLayoutEffect(()=>{
    const {school}=props;
    if (!school) return;
    school.current=tank?.fish;
    return ()=>{school.current=undefined;};
  },[props.school,tank?.fish]);
  const addingFish = session?.team?.addingFish;
  const confirmedSerial = session?.team?.confirmedSerial;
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
  if(tank) tools.push(
    {id:'paint',label:'그리기',icon:Pencil,hint:'직접 그린 물고기는 내가 수조에 다가가면 알아보고 반겨요'},
    {id:'book',label:'내 물고기',icon:BookOpen, disabled:addingFish,
      hint:addingFish ? '새 식구를 저장 중이에요' : '이름을 짓고 성장과 포만감을 확인하거나 한 마리를 따라가요'},
  );
  function finishFloor() {
    if(!session)return;
    session.view.floorRow=undefined;
    session.select('inspect');
  }
  const choose = (tool: Tool) => {
    if (!session || tool.disabled) return;
    if (isLandscaping(session.view.tool) && !isLandscaping(tool.id)) finishFloor();
    if(tank && (tool.id==='paint'||tool.id==='adopt'||tool.id==='book')) {
      setPanel(tool.id);
      return;
    }
    if (tool.immediate) session.act({ tool: tool.id, value: tool.active === undefined ? undefined : Number(!tool.active) });
    else session.select(tool.id);
  };
  function speed(n: number) {
    if (!session || team) return;
    session.view.speed = n;
    refresh();
  }
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.isComposing || ev.repeat || ev.altKey || !session) return;
      if (panel==='paint' || panel==='book' || panel==='adopt' || panel==='theme' || ev.target instanceof HTMLInputElement) return;
      if (!panel && lens && !ev.ctrlKey && !ev.metaKey && (ev.code==='KeyH'||(ev.key==='Escape' && lens.cinema))) cinema(!lens.cinema);
      else if (ev.key === 'Escape') {
        if (panel) setPanel(undefined);
        else if (isLandscaping(session.view.tool)) finishFloor();
        else if (canvas.current?.parentElement?.querySelector('.tank-clock-panel')) return;
        else if (full && !document.fullscreenElement) toggle();
        else if (!full && onExit) onExit();
        else return;
      } else if (panel || (lens?.cinema && ev.code!=='KeyF')) return;
      else if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ' && !team) session.undo();
      else if (ev.ctrlKey || ev.metaKey) return;
      else if (ev.code === 'KeyF') toggle();
      else if (ev.code === 'Space' && !team && !(ev.target instanceof HTMLButtonElement && ev.target.matches(':focus-visible'))) speed(session.view.speed ? 0 : 1);
      else if (/^[1-9]$/.test(ev.key) && tools[Number(ev.key)-1]) choose(tools[Number(ev.key)-1]);
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const view = session?.view;
  const current = tools.find(t => t.id === view?.tool) ?? tools[0];
  const editing=!!view && !lens?.cinema && isLandscaping(view.tool);
  const cell=view?.floorCell;
  const here=cell && tank ? tank.decor[inCell(tank,cell)]?.kind ?? (hasKelp(tank,originalKelp(cell))?'kelp':undefined) : undefined;
  const item=tools.find(t=>t.id===(here==='lamp'?'lantern':here))?.label;
  const hint = tools.find(t => t.id === hover) ?? current;
  const shared = session?.team;
  const stat = session?.stats ?? [];
  const warn = session?.warning || shared?.error;
  const feedback = shared?.notice || session?.feedback;
  const ready = session?.world && !failure;
  const sync = shared?.dirty ? '저장 중…' : shared?.resting ? '휴식 중 · 조작하면 다시 시작'
    : shared?.record ? shared.record.editor + ' 님이 저장' : '';
  const teamName = preview ? '이 브라우저에서 함께' : '사무실 공동 공간';
  return <>
    <div className="hab-head">
      {onExit && <button autoFocus className="hab-return" onClick={onExit} title="사무실로 돌아가기 (Esc)" aria-label="사무실로 돌아가기"><ArrowLeft/></button>}
      <strong className="hab-title"><Fish/>사무실 수족관</strong>
      <div className="hab-modes" aria-label="저장 공간">
        <button aria-pressed={!team} title="이 기기에만 저장해요" onClick={() => setTeam(false)}><User/>개인 연습</button>
        <button aria-pressed={team} title={teamName} onClick={() => setTeam(true)}><Users/>{preview ? '탭 공유' : '함께 키우기'}</button>
      </div>
      <div className="hab-head-right">
        <button className="hab-theme-toggle" aria-haspopup="dialog" aria-label="수조 배경" title="수조 배경"
          onClick={() => setPanel('theme')}><ImageIcon/><span>배경</span></button>
        <button className="hab-test" aria-expanded={panel==='test'} onClick={() => setPanel(panel==='test' ? undefined : 'test')}><FlaskConical/>실험실<ChevronDown size={13}/></button>
        <button title="조작 안내" aria-label="조작 안내" onClick={() => setPanel(panel==='help' ? undefined : 'help')}><HelpCircle/></button>
        <button title="전체 화면 (F)" aria-label="전체 화면" onClick={toggle}>{full ? <Minimize/> : <Maximize/>}</button>
      </div>
    </div>
    <div className="hab-stage" data-editing={editing} onPointerMove={lens?.cinema?reveal:undefined} onPointerDown={lens?.cinema?reveal:undefined}>
      <canvas key={attempt} ref={canvas} className="hab-canvas" aria-label="열대어 수족관" tabIndex={0} />
      {ready && lens?.cinema && <div className="tank-restore" data-awake={waking}>
        <button onClick={()=>cinema(false)} aria-label="감상 종료">감상 종료 · H</button>
      </div>}
      {ready && editing && lens && lens.zoom===1 && ROWS.map(row=>
        <span key={row} className="hab-depth-row" aria-hidden="true" data-active={row===(cell?.row??view?.floorRow)}
          style={{top:floorY(row)*100+'%'}}>{rowName[row]}</span>)}
      {ready && editing && session && view && lens && tank && <div className="hab-floor" role="group" aria-label="바닥 꾸미기">
        <strong>{current?.label}</strong>
        <div role="group" aria-label="배치할 줄">
          {ROWS.map(row=><button key={row} aria-pressed={view.floorRow===row} data-hover={cell?.row===row}
            title={'모래 위 물속을 누르면 '+rowName[row]+' 줄에 배치해요'}
            onClick={()=>{view.floorRow=view.floorRow===row?undefined:row;refresh();}}>{rowName[row]}</button>)}
        </div>
        {view.tool==='terrace' && <div role="group" aria-label="암초 높이">
          {[1,2,3].map(n=><button key={n} aria-pressed={(view.floorLevel??2)===n}
            onClick={()=>{view.floorLevel=n;refresh();}}>{n}단</button>)}
        </div>}
        {(view.tool==='kelp'||view.tool==='erase') && <button className="hab-edge-kelp"
          onClick={()=>session.act({tool:'edgeKelp',value:tank.clearedKelp===63?1:0})}>
          {tank.clearedKelp===63?'기본 해초 복원':'기본 해초 정리'}</button>}
        <span>{cell ? rowName[cell.row]+' '+(cell.col+1)+'번째 칸 · '+(item??'빈칸') :
          view.floorRow!==undefined ? '물속을 누르면 '+rowName[view.floorRow]+' 줄에 놓아요' : '바닥 칸을 누르거나 줄을 골라 주세요'}</span>
        <div className="hab-floor-zoom">
          <button aria-label="축소" disabled={lens.zoom<=.68} onClick={()=>lens.move(.8,.5,1)}><Minus/></button>
          <button aria-label="시점 복원" onClick={()=>lens.reset()}>{Math.round(lens.zoom*100)}%</button>
          <button aria-label="확대" disabled={lens.zoom>=4} onClick={()=>lens.move(1.25,.5,1)}><Plus/></button>
        </div>
        <button className="hab-floor-done" aria-label="배치 완료" onClick={finishFloor}><Check/>완료</button>
      </div>}
      {ready && !lens?.cinema && !editing && <>
        <div className="hab-stats">{stat.map(s => <span key={s.label}>{s.label} <b data-tone={s.tone}>{s.value}</b></span>)}</div>
        <TankLighting state={props.lighting}/>
        {tank && lens && <>
          {following && !addingFish && <FishStatus tank={tank} fish={following} greeting={view?.greetings?.some(p=>p.id===following.id && p.greeting)}
            edit={()=>setPanel('book')} close={()=>lens.reset()}/>}
          <div className="tank-lens">
            {props.WalkPanel && !props.split && <button className="tank-walk" title="한쪽에서 걸으며 수조를 봐요" onClick={()=>props.setWalking(true)}><Footprints/>두 화면</button>}
            {preview && !onExit && !props.split && <button title="내가 수조 앞에 갔을 때의 모습을 시험해요" aria-label="사무실 산책" onClick={()=>previewVisitor(userId)}>산책</button>}
            <button title="이름표" aria-label="이름표" aria-pressed={lens.labels} onClick={()=>{lens.labels=!lens.labels;refresh();}}><Tags/></button>
            <button title="축소" aria-label="축소" disabled={lens.zoom<=.68} onClick={()=>lens.move(.8)}><Minus/></button>
            <button className="tank-pct" title="시점 복원" aria-label="시점 복원" onClick={()=>lens.reset()}>{Math.round(lens.zoom*100)}%</button>
            <button title="확대" aria-label="확대" disabled={lens.zoom>=4} onClick={()=>lens.move(1.25)}><Plus/></button>
            <button className="tank-cinema" title="메뉴 숨기기 (H)" onClick={()=>cinema(true)}><MonitorPlay/>감상</button>
          </div>
        </>}

      </>}
      {!ready && !failure && !warn && <div className="hab-center">수족관을 불러오는 중…</div>}
      {(failure || warn) && <div className="hab-center" role="alert">{failure || warn}
        {failure ? <button onClick={() => { setFailure(''); retry(i => i+1); }}>화면 다시 열기</button>
          : shared ? <><button onClick={() => void shared.retry()}>다시 연결</button><button onClick={() => setTeam(false)}>개인 연습으로</button></>
          : session?.broken && <button onClick={() => session.start(aquarium.presets[0].id)}>새 연습장</button>}
      </div>}
    </div>
    <div className="hab-bottom">
      <div className="hab-line">
        <div className="hab-news" data-feedback={!!feedback} role="status"><Waves/>
          {session?.temporary && <button title="다른 창의 연습장을 보호하기 위해 이 창은 저장하지 않아요. 그 창을 닫고 눌러 주세요." onClick={() => retry(i=>i+1)}>임시 연습 · 다시 불러오기</button>}
          <span title={feedback || session?.status}>{feedback || session?.status}</span>
        </div>
        {team ? <div className="hab-sync"><span>{teamName}　{sync}</span>
          {preview && !onExit && <b>{name}</b>}
          {preview && !onExit && <a href={'#aquarium-team'+(userId==='demo' ? '-guest' : '')} target="_blank" rel="noopener noreferrer">테스트 창 열기</a>}
        </div>
          : <div className="hab-speed">
            <button title="되돌리기 (Ctrl+Z)" aria-label="되돌리기" disabled={!session?.canUndo} onClick={() => session?.undo()}><Undo2/></button>
            <button title="재생 / 일시 정지 (Space)" aria-label={view?.speed ? '일시 정지' : '재생'} aria-pressed={view?.speed===0} onClick={() => speed(view?.speed ? 0 : 1)}>{view?.speed ? <Pause/> : <Play/>}</button>
            {[1,4,16].map(n => <button key={n} aria-pressed={view?.speed===n} onClick={() => speed(n)}>{n}×</button>)}
            <button title="30초 넘기기" onClick={() => session?.skip()}>+30초</button>
          </div>}
      </div>
      <div className="hab-tools" aria-label="도구" role="group" onPointerLeave={() => hoverTool('')}>
        {tools.map(({icon:Icon,...tool}, i) =>
          <button key={tool.id} data-tool={tool.id} title={tool.hint} disabled={tool.disabled}
            aria-pressed={tool.immediate ? tool.active : view?.tool===tool.id}
            className={tool.immediate ? 'hab-instant' : ''} onPointerEnter={() => hoverTool(tool.id)}
            onClick={() => choose({icon:Icon,...tool})}>
            {i<9 && <kbd>{i+1}</kbd>}<Icon color={colors[tool.id] ?? '#a7c5fb'} size={22}/>{tool.label}
            {tool.active !== undefined && <i className={tool.active ? 'running' : ''}/>}
          </button>)}
      </div>
      <div className="hab-hint"><MousePointer2/><strong>{hint?.label}</strong><span>{hint?.hint}</span>
        <small>휠로 확대·축소　·　드래그로 이동　·　H 감상</small></div>
    </div>
    {panel==='theme' && <ThemePicker current={props.theme} close={()=>setPanel(undefined)} choose={theme=>{
      props.setTheme(theme);
      if (!saveTankTheme(userId,theme)) session?.tell('이 기기에 배경을 저장하지 못해 이번에만 적용해요.');
      setPanel(undefined);
    }}/>}
    {tank && panel==='paint' && <FishPainter userId={userId} artist={name} full={tank.fish.length>=MAX_FISH}
      onClose={()=>setPanel(undefined)} onSubmit={(art,name)=>updateFish({tool:'paint',art,name,x:.5,y:.43})}/>}
    {tank && (panel==='adopt'||panel==='book') && <FishBook tank={tank} greetings={view?.greetings} adopt={panel==='adopt'} team={team}
      busy={!!shared?.dirty} confirmedSerial={confirmedSerial} close={()=>setPanel(undefined)} focus={lens?.follow ?? 0} watch={watch} update={updateFish}/>}
    {(panel==='test'||panel==='help') && session && <div className="hab-shade" onClick={() => setPanel(undefined)}>
      <aside role="dialog" aria-label={panel==='test'?'실험실':'조작 안내'} onClick={ev => ev.stopPropagation()}>
        <header>{panel==='test' ? '실험실' : '조작 안내'}<button autoFocus aria-label="닫기" onClick={() => setPanel(undefined)}><X/></button></header>
        {panel === 'test' ? <>
          <h3>도트 크기</h3>
          <div className="hab-density">{['작게','기본','크게'].map((label,i) =>
            <button key={label} aria-pressed={view?.pixel===i+1} onClick={() => {session.view.pixel=i+1; refresh();}}>{label}</button>)}</div>
          <h3>상황별 테스트</h3>
          {team ? <><p>시간 조절과 초기화는 개인 연습에서만 가능해요. 공동 수조는 그대로 유지돼요.</p>
            <button className="hab-option" onClick={() => setTeam(false)}>개인 연습으로 돌아가기</button></>
          : <>{aquarium.presets.map(p => <button key={p.id} className="hab-option" onClick={() => {session.start(p.id);setPanel(undefined);}}>
            <span><RotateCcw/>{p.label}</span>{p.hint}</button>)}
            <p>선택한 상황으로 연습장을 새로 시작해요. 직전 상태는 되돌리기로 복원할 수 있어요.</p></>}
        </> : <>
          <h3>사무실 수족관</h3>
            <p>입양에서 종을 고르거나 그리기로 새 친구를 그려 보세요. 내 물고기에서는 이름을 짓고 성장 과정을 볼 수 있어요.</p>
            <p>휠로 확대·축소하고 화면을 끌어 보세요. 배율을 누르면 시점이 돌아와요. H로 감상 화면을 열고 닫아요.</p>
            <p>물고기를 누르면 가까이 따라가요. 직접 그린 친구는 그린 사람이 수조 앞에 오면 다가와 하트로 인사해요.</p>
            <p>시계를 누르면 사무실 시간과 날씨를 따라가요. 시각 숫자를 누르면 이 화면에서만 시간을 바꾸고 새벽·낮·노을·밤의 조명을 조절할 수 있어요.</p>
            <p>오른쪽 위 배경 버튼으로 풍경을 바꿔 보세요. 공동 수조에서도 내 화면에만 적용돼요.</p>
            <p>바닥 꾸미기 도구를 선택하면 뒤·중간·앞 세 줄이 나타나요. 원하는 칸을 누르면 같은 칸의 장식만 바뀌어요. 줄을 고르면 물속을 눌러도 그 줄에 놓을 수 있어요. 완료나 Esc로 마쳐요.</p>
            {props.WalkPanel && <p>두 화면을 열면 방향키로 사무실을 걸으며 유리 너머 모습을 볼 수 있어요. 탭 공유에서는 {name} 이름으로 그림을 올려요. 테스트 창을 열면 다른 사람으로 참여해요.</p>}
          <p>수질과 산소, 포만감을 높게 유지하면 조개에서 진주가 생기고 치어가 태어나요. 초록불이 켜진 장치는 작동 중이에요.</p>
          <p>산소가 부족하면 물고기가 수면에 모여요. 산소 공급기와 여과기를 켜고 남은 먹이를 치우거나 물을 갈아 주세요.</p>
          <h3>저장과 공동 플레이</h3>
          <p>개인 연습은 이 기기에 자동 저장돼요. {preview ? '탭 공유를 누르고 같은 브라우저에서 이 화면을 하나 더 열어 두 창 모두 탭 공유를 선택하세요. 사무실 서버에는 전송하지 않아요.' : '함께 키우기에서는 사무실 멤버가 수조 하나를 같이 돌봐요.'} 공동 수조는 마지막 조작 후 10분이 지나면 다음 조작까지 쉬어요.</p>
          <h3>단축키</h3>
          <p>1~9　도구 선택　 ·　 F　전체 화면<br/>개인 연습에서 Space　재생·정지　 ·　 Ctrl+Z　되돌리기</p>
          <button className="hab-option" onClick={() => setPanel(undefined)}><span><Check/>확인</span></button>
        </>}
      </aside>
    </div>}
  </>;
}
