import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Footprints, Pause, RotateCcw, X } from 'lucide-react';
import { PerspectiveCamera, Plane, Raycaster, Texture, Vector2, Vector3, WebGLRenderer } from 'three';
import { watchVisitors } from '../../habitat/aquarium/visitors';
import { growthLabel, type Swimmer } from '../../habitat/aquarium/model';
import { OfficeTankGlass } from '../domain/officeTankGlass';
import { aquariumWalkRoom, WALKERS, type WalkCharacter } from '../domain/aquariumWalk';
import { officeAquariumAimed } from '../domain/officeAquarium';
import { isOfficeMoveCode, isOfficeShortcutChord, isOfficeTypingTarget, officeKeyDirection } from '../domain/officeInput';
import { officeWalkerBusy, sendOfficeWalker, walkOffice } from '../domain/officeMove';
import { OfficeScene } from '../render/OfficeScene';
import { OFFICE_OUTPUT_COLOR_SPACE, officeColor } from '../render/officeColor';
import type { TerraceSelection } from '../render/terraceWeather';
import './aquariumWalk.css';

type WalkProps = {
  school: {readonly current: readonly Swimmer[] | undefined};
  onClose:()=>void;
  minutes?: number;
  weather?: TerraceSelection['weather'];
};

const arrows = [
  ['ArrowUp', '위로', ArrowUp], ['ArrowLeft', '왼쪽으로', ArrowLeft],
  ['ArrowDown', '아래로', ArrowDown], ['ArrowRight', '오른쪽으로', ArrowRight],
] as const;

function mountWalk(canvas: HTMLCanvasElement, school: WalkProps['school']) {
  const room = aquariumWalkRoom();
  const renderer = new WebGLRenderer({canvas, antialias:false, powerPreference:'low-power'});
  renderer.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE;
  renderer.setClearColor(officeColor('#172535'));
  const scene = new OfficeScene(() => new Texture());
  scene.enableDaylight();
  scene.setRoom(room.grid,room);
  scene.setProps(room.props);
  let character: WalkCharacter = WALKERS[0];
  const player = scene.addPerson(character.art,true);
  let me = room.start();
  const unwatch = watchVisitors(() => {
    const visitor = room.through(me,character);
    return visitor ? [{...visitor,stayVisible:true}] : [];
  });

  const camera = new PerspectiveCamera(18,1,.5,65);
  const floor = new Plane(new Vector3(0,1,0),0);
  const ray = new Raycaster();
  const keys = new Set<string>();
  const touches = new Map<number,string>();
  let raf = 0, last = 0, span = 7, headingToTank = false;

  function draw() {
    // 유리 앞에서는 카메라가 고정되고 방 가장자리로 벗어나는 동안에만 따라간다.
    const x = room.tank.x + Math.sign(me.x-room.tank.x) *
      Math.max(0,Math.abs(me.x-room.tank.x) - span*camera.aspect*.34);
    const z = Math.max(.46*span-1.18,me.z-.46*span);
    camera.position.set(x,16,z+18);
    camera.lookAt(x,0,z);
    camera.updateMatrixWorld();
    scene.stepWalls(me,0,true,camera.position);
    scene.placePerson(player,me);
    scene.stepSeeThrough(player,camera);
    renderer.render(scene.world,camera);
  }
  function resize() {
    const {clientWidth:w,clientHeight:h} = canvas;
    if (!w || !h) return;
    camera.aspect = w/h;
    span = Math.max(4.2,Math.min(8.6,7.9/camera.aspect));
    camera.fov = Math.atan(span/(2*Math.hypot(16,18))) * 360/Math.PI;
    camera.updateProjectionMatrix();
    renderer.setSize(Math.round(32*span*camera.aspect),Math.round(32*span),false);
    draw();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  // The demo has a live tank next door. Sample its appearance, never a second
  // simulation or another storage subscription. Positions and hunger change
  // constantly, but only the roster, growth stages and drawings need new frames.
  const glass = new OfficeTankGlass();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let roster: {id:number;kind:number;stage:string;pixels?:string;parts?:string}[] = [];
  function animateGlass() {
    if (document.hidden) return;
    const fish = school.current ?? [];
    const changed = fish.length !== roster.length || fish.some((f,i)=>{
      const old=roster[i];
      return old.id!==f.id || old.kind!==f.kind || old.stage!==growthLabel(f)
        || old.pixels!==f.art?.pixels || old.parts!==f.art?.parts;
    });
    if (changed) {
      roster=fish.map(f=>({id:f.id,kind:f.kind,stage:growthLabel(f),pixels:f.art?.pixels,parts:f.art?.parts}));
      glass.setFish(fish);
    } else if (!fish.length || reduced.matches) return;
    const {front,side}=glass.paint(performance.now());
    if (scene.writeAquarium(front,side) && !raf) draw();
  }
  animateGlass();
  const glassTimer=window.setInterval(animateGlass,125);

  function stop(reset = false) {
    keys.clear();
    touches.clear();
    cancelAnimationFrame(raf);
    raf = 0;
    headingToTank = false;
    me = reset ? room.start() : {...me,moving:false,walkT:0,goal:null,path:[]};
    scene.stepMark(1,true);
    draw();
  }
  const blocked = () => document.hidden || isOfficeTypingTarget(document.activeElement)
    || !!document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]');
  function tick(now: number) {
    raf = 0;
    if (blocked()) return stop();
    const dt = Math.max(0,Math.min(.08,(now-last)/1000));
    last = now;
    const inputs = [...keys,...touches.values()];
    const direction = officeKeyDirection(inputs);
    walkOffice(me,room.grid,direction,dt);
    if (headingToTank && !officeWalkerBusy(me)) {
      me.dir = 'U';
      headingToTank = false;
    }
    const mark = scene.stepMark(dt,false);
    draw();
    if (mark || inputs.length || officeWalkerBusy(me)) raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function beginStep() {
    // 한 프레임 사이에 뗀 짧은 탭도 방향을 바꾸고 한 걸음 내딛는다.
    headingToTank = false;
    walkOffice(me,room.grid,officeKeyDirection([...keys,...touches.values()]),1/30);
    wake();
  }
  function keyDown(event: KeyboardEvent) {
    if (!isOfficeMoveCode(event.code) || event.defaultPrevented || event.isComposing ||
      isOfficeShortcutChord(event) || blocked()) return;
    event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    beginStep();
  }
  function keyUp(event: KeyboardEvent) { keys.delete(event.code); }
  function blur() { stop(); }
  function point(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    canvas.focus({preventScroll:true});
    if (blocked()) return;
    const rect = canvas.getBoundingClientRect();
    const pointer = new Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    ray.setFromCamera(pointer,camera);
    const p = ray.ray.intersectPlane(floor,new Vector3());
    if (!p) return;
    const {origin:o,direction:d} = ray.ray;
    const glass = officeAquariumAimed([room.tank],{x:p.x,z:p.z,ray:{
      ox:o.x,oy:o.y,oz:o.z,dx:d.x,dy:d.y,dz:d.z,
    }},()=>true);
    const target = glass ? sendOfficeWalker(me,room.grid,glass.x,glass.z+1) : sendOfficeWalker(me,room.grid,p.x,p.z);
    if (target) {
      headingToTank = !!glass;
      if (glass) me.path.push({x:glass.x,z:target.z});
      scene.showMark(glass?.x ?? target.x,target.z);
      wake();
    }
  }
  window.addEventListener('keydown',keyDown);
  window.addEventListener('keyup',keyUp);
  window.addEventListener('blur',blur);
  document.addEventListener('visibilitychange',blur);
  canvas.addEventListener('pointerdown',point);
  return {
    stop,
    choose(next:WalkCharacter) {
      if (character === next) return;
      character = next;
      scene.setPersonArt(player,character.art);
      draw();
    },
    light(minutes:number,weather:TerraceSelection['weather']) {
      scene.daylight?.update({enabled:true,blind:0,live:false,minutes,mode:weather,weather},true);
      draw();
    },
    press(id:number,code:string) {
      if (touches.has(id) || blocked()) return;
      touches.set(id,code);
      beginStep();
    },
    release(id:number) { touches.delete(id); },
    dispose() {
      window.clearInterval(glassTimer);
      unwatch();
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      window.removeEventListener('keydown',keyDown);
      window.removeEventListener('keyup',keyUp);
      window.removeEventListener('blur',blur);
      document.removeEventListener('visibilitychange',blur);
      canvas.removeEventListener('pointerdown',point);
      scene.dispose();
      renderer.dispose();
    },
  };
}

function Portrait({character}:{character:WalkCharacter}) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(()=>{
    const icon = document.createElement('canvas');
    icon.width=24;
    icon.height=30;
    const c = icon.getContext('2d');
    if (!c || !ref.current) return;
    const {w,h,data} = character.art.D;
    const image = c.createImageData(w,h);
    image.data.set(data);
    c.putImageData(image,-4,-2);
    ref.current.src = icon.toDataURL();
  },[character]);
  return <img width={16} height={20} ref={ref} alt="" draggable={false}/>;
}

export default function AquariumWalk({ onClose,minutes,weather='sun',school }: WalkProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const walk = useRef<ReturnType<typeof mountWalk>>();
  const [character,choose] = useState<WalkCharacter>(WALKERS[0]);
  const [lost,setLost] = useState(false);
  useEffect(() => {
    if (lost) return;
    const el = canvas.current!;
    const onLost = () => setLost(true);
    try { walk.current = mountWalk(el,school); }
    catch { onLost(); return; }
    el.addEventListener('webglcontextlost',onLost);
    return () => {
      el.removeEventListener('webglcontextlost',onLost);
      walk.current?.dispose();
      walk.current = undefined;
    };
  },[lost,school]);
  useEffect(()=>{walk.current?.choose(character);},[character,lost]);
  useEffect(()=>{
    if (lost) return;
    if (minutes !== undefined) {
      walk.current?.light(minutes,weather);
      return;
    }
    const sync = () => {
      const now = new Date();
      walk.current?.light(now.getHours()*60+now.getMinutes(),weather);
    };
    sync();
    const timer = window.setInterval(sync,60_000);
    return () => window.clearInterval(timer);
  },[minutes,weather,lost]);
  return <section className="office-walk" aria-label="사무실 산책">
    <header><Footprints/><strong>사무실 산책</strong>
      <div className="walk-people" role="group" aria-label="산책할 캐릭터">
        {WALKERS.map(person=><button key={person.id} type="button" aria-pressed={character === person}
          title={person.name+'로 산책하기'} onClick={()=>choose(person)}>
          <Portrait character={person}/>{person.name}
        </button>)}
      </div>
      <button type="button" onClick={onClose} title="산책 닫기" aria-label="산책 닫기"><X/></button>
    </header>
    {lost ? <div className="walk-fail" role="alert">사무실 화면을 열지 못했어요.
      <button type="button" onClick={()=>setLost(false)}>다시 열기</button></div>
      : <canvas ref={canvas} tabIndex={0} aria-label="사무실 바닥을 누르면 그곳까지 걸어요"/>}
    <footer>
      <div className="walk-controls">
        <div className="walk-pad" role="group" aria-label="방향 조작">
          {arrows.map(([code,dir,Icon])=><button key={code} type="button" aria-label={dir+' 걷기'}
            onPointerDown={ev=>{
              if (ev.button !== 0) return;
              ev.currentTarget.focus({preventScroll:true});
              ev.currentTarget.setPointerCapture(ev.pointerId);
              walk.current?.press(ev.pointerId,code);
            }}
            onPointerUp={ev=>walk.current?.release(ev.pointerId)}
            onPointerCancel={ev=>walk.current?.release(ev.pointerId)}
            onLostPointerCapture={ev=>walk.current?.release(ev.pointerId)}
            onKeyDown={ev=>{
              if (ev.key !== 'Enter' && ev.key !== ' ') return;
              ev.preventDefault();
              walk.current?.press(-1,code);
            }}
            onKeyUp={()=>walk.current?.release(-1)}
            onBlur={()=>walk.current?.release(-1)}
          ><Icon/></button>)}
        </div>
        <div className="walk-actions">
          <button type="button" onClick={()=>walk.current?.stop(true)}><RotateCcw/>수조 앞으로</button>
          <button type="button" onClick={()=>walk.current?.stop()}><Pause/>멈추기</button>
        </div>
      </div>
      <p>WASD · 방향키로 걷거나 바닥과 수조를 눌러 보세요.</p>
    </footer>
  </section>;
}
