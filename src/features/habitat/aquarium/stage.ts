import {
  CanvasTexture, LinearFilter, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene,
  ShaderMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { Frame, StageFactory } from '../types.ts';
import { behavior, displayName, growthLabel, isLandscaping, type Tank } from './model.ts';
import { dot, ink, paintBed, paintFront, paintGarden, paintSandLife, snap, type Brush } from './bed.ts';
import { anchor, cellContents, edgePlants, floorHit, floorY, hasKelp, kelpHit } from './floor.ts';
import { floorGrid } from './floorGrid.ts';
import { kelp, thicket } from './shoals.ts';
import { fishArt, fishHit } from './fish.ts';
import { drift, jelly } from './reef.ts';
import { paintBackdrop, deepDrifters } from './backdrops.ts';
import { DEFAULT_TANK_THEME, type TankTheme } from './themes.ts';
import { paintRoom } from './room.ts';
import { WindowView } from './windowView.ts';
import { drawVisitors, visibleVisitors } from './visitors.ts';
import { GreetingSchool } from './greeting.ts';
import { readAdjustments, tankLight } from './illumination.ts';
import { TankCamera } from './camera.ts';
import { fragment, vertex } from './water.ts';
import { createCaustics } from './caustics.ts';

function bubble(c:Brush,x:number,y:number,size:number) {
  if(size===0) {dot(c,'#c4fcff',x,y);return;}
  const edge='#92e0f5';
  dot(c,'#ddffff',x,y-size,size);
  dot(c,edge,x-size,y,1,size);
  dot(c,edge,x+size,y,1,size);
  dot(c,edge,x,y+size,size);
  if(size===2) {
    dot(c,'#ecffff',x-1,y-1);
    dot(c,edge,x+1,y-1);
    dot(c,edge,x-1,y+1);
  }
}

function cascade(c:Brush,x:number,y:number,time:number,n:number,count:number){
  for(let i=0;i<count;i++){
    const u=(time*(.17+.011*(i%13))+i*.6287+n)%1;
    const sway=Math.sin(i*43.25+time*2+u*4);
    const a=x+(3+u*10)*(sway*.62+Math.sin(i*1.73)) + u*5*Math.sin(10*u-time);
    const b=y-u*(y-6);
    c.globalAlpha=Math.min(1,(1-u)*5)*(.52+.23*Math.sin(i+time*3)+u*.23);
    bubble(c,a,b,i%11===0?2:i%3===0?1:0);
  }
  c.globalAlpha=1;
}

/** 배경과 바닥을 반씩 줄여 가며 섞는다. 한 번에 줄이면 몇 점만 골라 담겨 얼룩이 진다. */
function soften(c:Brush,...layers:HTMLCanvasElement[]) {
  const {width,height}=layers[0], work=document.createElement('canvas'), b=work.getContext('2d')!;
  work.width=width; work.height=height;
  for(const layer of layers) b.drawImage(layer,0,0);
  let w=width,h=height;
  while(w>24) {
    const nw=Math.max(12,w>>1), nh=Math.max(6,h>>1);
    b.globalCompositeOperation='copy';
    b.drawImage(work,0,0,w,h,0,0,nw,nh);
    w=nw;h=nh;
  }
  c.canvas.width=w; c.canvas.height=h;
  c.drawImage(work,0,0,w,h,0,0,w,h);
}

function animateWater(c:Brush,width:number,height:number,t:Tank,time:number,simulation:number,closeup:number) {
  c.globalAlpha=1-closeup*.7;
  for(let i=0;i<84;i++) {
    const x = ((i*i*.041+time*.007)%1)*width;
    const y = ((i*.717-time*.013)%1+1)%1 * height*.75+8;
    dot(c,i%4===0?'#abeced':'#83c7da',x,y);
  }
  c.globalAlpha=1;
  if(t.pump) {
    cascade(c,width*.16,height*floorY(0),time,.3,79);
    cascade(c,width*.876,height*.62,time,.2,31);
  }
  for (const o of t.decor) if(o.kind==='vent') {
    const {x,y,scale}=anchor(o,width,height);
    cascade(c,x,y-23*scale,time,o.x,52);
  }
  if(t.filter) for(let i=0;i<24;i++){
    const u=(time*.64+i*.117)%1;
    dot(c,'#ccfdff9c',width*.735-20*u+5*Math.sin(i*.4),8+u*11,1+snap(2*u));
  }
  for(const f of t.food) {
    const x=f.x*width, y=f.y*height;
    dot(c,ink,x-1,y-1,3,3);
    dot(c,'#fa8c35',x-1,y-1,2,2);
    dot(c,'#ffe4a5',x-1,y-1);
  }
  for(const wave of t.waves) {
    const u = Math.max(0,(simulation-wave.born/10)/2.2);
    const x=width*wave.x,y=height*wave.y;
    if(u>=1) continue;
    if(wave.kind==='water' || wave.kind==='ring'){
      for(let i=0;i<52;i++) {
        const a=i*Math.PI/26;
        dot(c,'#c1f4ef',x+Math.cos(a)*u*(wave.kind==='water'?width:63),y+Math.sin(a)*u*51);
      }
      for(let i=0;i<9;i++) bubble(c,x+Math.sin(i)*28*u,y-i*4*u,i%3);
    } else for(let i=0;i<6;i++){
      const spread=(wave.kind==='birth'?31:11)*u;
      const sx=x+Math.cos(i*2.4)*spread,sy=y+Math.sin(i*2.4)*spread-25*u;
      dot(c,'#ffe76b',sx-1,sy,3);
      dot(c,'#fff8b6',sx,sy-2,1,5);
    }
  }
}

// Tiny rose heart with a one-pixel rim and a glint. Keep it clear of the
// tracking marker and the name tag, even while the fish is turning.
const heartRows = ['.##.##.','#WWRPR#','#WPPPR#','#PPPRR#','.#PRR#.','..#R#..','...#...'];
function greetingHeart(c:Brush, x:number, y:number, progress:number) {
  const left=snap(x-3+1.6*Math.sin(progress*Math.PI*1.7)), top=snap(y-10*progress);
  c.save();
  c.globalAlpha=Math.min(1,progress*10,(1-progress)*5);
  heartRows.forEach((row,j)=>{
    for(let i=0;i<7;i++) {
      const pixel=row[i];
      if (pixel!=='.') dot(c,pixel==='#'?'#6d2147':pixel==='W'?'#fff8e7':pixel==='R'?'#f33967':'#ff7a96',left+i,top+j);
    }
  });
  if(progress<.56) {
    dot(c,'#fffcbc',left-3,top+5);
    dot(c,'#fffcbc',left+9,top+1,3);
    dot(c,'#fffcbc',left+10,top,1,3);
  }
  c.restore();
}

function surface(alpha = false) {
  const c = document.createElement('canvas').getContext('2d',{alpha});
  if (!c) throw new Error('수조 그림을 만들 수 없어요');
  return c;
}

function sheet(c: Brush) {
  const texture = new CanvasTexture(c.canvas);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

const aquariumStage: StageFactory<Tank> = (canvas,dispatch,inform) => {
  const renderer = new WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'low-power'});
  renderer.setPixelRatio(1);
  const c = surface(), bed = surface(true), background = surface(), room = surface(true);
  const swimmers = surface(true), foreground=surface(true);
  const texture = sheet(c), outside = sheet(room), creatures = sheet(swimmers);
  // 풍경을 아주 작게 줄인 그림. 확대했을 때 뒤를 가라앉힐 물빛이라, 배경마다 색을 따로 정하지 않아도 어울린다.
  const blur = surface(true), still = sheet(blur);
  still.minFilter = still.magFilter = LinearFilter;
  const scene = new Scene(), camera = new OrthographicCamera(-1,1,1,-1,0,1);
  const caustics = createCaustics();
  const school = new GreetingSchool();
  const initialLight = tankLight({minutes:720,weather:'sun'},'day',readAdjustments());
  let vista: WindowView | undefined;
  const uniforms = {
    panorama:{value:outside as import('three').Texture},
    lightField:{value:caustics.texture},
    windowLight:{value:1},ambient:{value:1},ceiling:{value:1},
    shade:{value:new Vector3()},sunlight:{value:new Vector3()},haze:{value:new Vector3()},
    skyTop:{value:new Vector3()},skyMid:{value:new Vector3()},skyLow:{value:new Vector3()},
    gain:{value:1},rays:{value:1},warmth:{value:0},cloud:{value:0},direction:{value:0},dawn:{value:0},solarPhase:{value:0},
    anchor:{value:new Vector2(.5,.5)},zoom:{value:1},
    impact:{value:new Vector3(0,0,-1)},
    tetras:{value:Array.from({length:16},()=>new Vector2())},tetraCount:{value:0},
    artwork:{value:texture},creatures:{value:creatures},room:{value:outside},pad:{value:new Vector2()},
    seconds:{value:0},aspect:{value:1},sun:{value:1},
    dusk:{value:0},lamps:{value:1},algae:{value:0},lampCount:{value:0},
    jellies:{value:Array.from({length:3},()=>new Vector2())},
    orbs:{value:Array.from({length:13},()=>new Vector2())},focus:{value:new Vector2(-1,-1)},
    closeup:{value:0},calm:{value:still as import('three').Texture},
  };
  const shader = new ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,depthTest:false,depthWrite:false});
  const plane = new PlaneGeometry(2,2);
  scene.add(new Mesh(plane,shader));
  canvas.style.imageRendering = 'pixelated';
  const tags = new Map<number, HTMLSpanElement>();
  let tank: Tank | undefined, view = new TankCamera(), current: Frame | undefined;
  let tool = '', lastDraw = -1, lastScenery = -Infinity, initialized = false, ambientOffset = 0;
  let paintedTheme: TankTheme | undefined, closeup = 0;
  const pointer = new Vector2(-1,-1);
  const point = (e: PointerEvent | WheelEvent) => {
    const rect = canvas.getBoundingClientRect();
    return pointer.set((e.clientX - rect.left)/rect.width,(e.clientY - rect.top)/rect.height);
  };
  const leave = () => pointer.set(-1,-1);
  const scroll = (e: WheelEvent) => {
    if(e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    point(e);
    const pixels=e.deltaY*(e.deltaMode===0?1:24);
    view.move(Math.exp(-Math.max(-150, Math.min(150,pixels))*.002), pointer.x, pointer.y);
  };
  let paintedTime = 0, pressed = 0;
  const positions = new Map<number,Vector3>();
  const pick = () => {
    if (!tank) return 0;
    const at = view.world(pointer.x,pointer.y);
    if (at.x<0 || at.x>1 || at.y<0 || at.y>1) return 0;
    const x = at.x*c.canvas.width, y = at.y*c.canvas.height;
    let nearest = 0, best = current?.tool === 'inspect' ? 1 : .26;
    for (let i=tank.fish.length-1; i>=0; i--) {
      const f=tank.fish[i], center=positions.get(f.id);
      if (!center) continue;
      const dx=center.x-x, dy=center.y-y;
      if (Math.abs(dx)>24 || Math.abs(dy)>14) continue;
      if (fishHit(center.z===f.face ? f : {...f,face:center.z},paintedTime,x,y,center.x,center.y)) return f.id;
      const wide = [5,6,16,17,20,23,24].includes(f.kind) || f.art;
      const d = Math.hypot(dx/(wide?21:13),dy/13);
      if (d < best) { nearest=f.id; best=d; }
    }
    return nearest;
  };
  const placement = (t:Tank,active:string,x:number,y:number) =>
    floorHit(x,y,current?.floorRow) ?? (active==='erase' ? kelpHit(t,x,y,c.canvas.width,c.canvas.height) : undefined);
  const click = () => {
    if(!tank || (view.cinema && !pressed)) return;
    const {x,y} = view.world(pointer.x,pointer.y);
    if (x<0 || y<0 || x>1 || y>1) return;
    // The toolbar can change after the last RAF and before pointerup.
    const active = current?.tool ?? tool;
    if (!view.cinema && isLandscaping(active)) {
      const cell=placement(tank,active,x,y);
      if(!cell) return inform('바닥 칸을 눌러 주세요. 줄을 고르면 위쪽에서도 놓을 수 있어요');
      dispatch({tool:active,cell,value:current?.floorLevel,expected:cellContents(tank,cell)});
      return;
    }
    const chosen = tank.fish.find(f=>f.id===pressed);
    if (!chosen && active !== 'inspect') {
      if (!pressed) dispatch({tool:active,x,y});
      return;
    }
    if(!chosen) {
      view.reset();
      return inform('전체 수조로 돌아왔어요');
    }
    view.cinema=false;
    if (current) current.tool='inspect';
    view.track(chosen.id);
    const greeting=current?.greetings?.some(p=>p.id===chosen.id && p.greeting);
    inform([displayName(chosen),growthLabel(chosen),'배부름 '+Math.round(chosen.full)+'%',behavior(tank,chosen,greeting)].filter(Boolean).join(' · '));
  };
  const fingers = new Map<number,Vector2>();
  const start = new Vector2();
  let dragged = false;
  let placingByTouch=false;
  const down = (e: PointerEvent) => {
    if(e.button===1) { e.preventDefault(); view.reset(); return; }
    if(e.button!==0 && e.button!==2) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,point(e).clone());
    start.set(e.clientX,e.clientY);
    dragged = e.button!==0 || fingers.size>1;
    const at=view.world(pointer.x,pointer.y);
    placingByTouch=!dragged && !view.cinema && e.pointerType==='touch' && isLandscaping(current?.tool??tool)
      && !!floorHit(at.x,at.y);
    pressed = dragged || (!view.cinema && isLandscaping(current?.tool??tool)) ? 0 : pick();
  };
  const move = (e: PointerEvent) => {
    const prev = fingers.get(e.pointerId);
    point(e);
    if(!prev) return;
    const other = [...fingers.values()].find(f=>f!==prev);
    if (other) {
      const old = prev.distanceTo(other);
      if(old>.01) view.move(pointer.distanceTo(other)/old,(other.x+prev.x)*.5,(other.y+prev.y)*.5);
    } else if (!placingByTouch) {
      dragged ||= Math.hypot(e.clientX-start.x,e.clientY-start.y)>5;
      if (dragged) view.pan(pointer.x-prev.x,pointer.y-prev.y);
    }
    prev.copy(pointer);
  };
  const cancel = (e: PointerEvent) => { fingers.delete(e.pointerId); };
  const up = (e: PointerEvent) => {
    if(!fingers.delete(e.pointerId)) return;
    point(e);
    if(!dragged && !fingers.size) click();
    if(e.pointerType==='touch') leave();
  };
  const block = (e: MouseEvent) => e.preventDefault();
  canvas.addEventListener('wheel',scroll,{passive:false});
  canvas.addEventListener('contextmenu',block);
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('pointerdown',down);
  canvas.addEventListener('pointerup',up);
  canvas.addEventListener('lostpointercapture',cancel);
  canvas.addEventListener('pointerleave',leave);
  return {
    draw(t,frame) {
      tank = t;
      current = frame;
      view = frame.tankCamera ?? view;
      if (tool !== frame.tool && frame.tool !== 'inspect' && view.follow) view.reset();
      if (!isLandscaping(tool) && isLandscaping(frame.tool) && view.zoom>1) view.pan(0,-view.zoom);
      tool = frame.tool;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if(!w || !h) return;
      const height = Math.max([0,282,208,154][frame.pixel],Math.min(476,snap(217*h/w)));
      const width = Math.max(120,Math.min(1100,snap(w/h*height)));
      const theme=frame.tankTheme ?? DEFAULT_TANK_THEME;
      if (!initialized || c.canvas.width !== width || c.canvas.height !== height) {
        initialized = true;
        swimmers.canvas.width=width*2;
        swimmers.canvas.height=height*2;
        swimmers.setTransform(2,0,0,2,0,0);
        swimmers.imageSmoothingEnabled=false;
        foreground.canvas.width = background.canvas.width = bed.canvas.width = c.canvas.width = width;
        foreground.canvas.height = background.canvas.height = bed.canvas.height = c.canvas.height = height;
        const padX=Math.ceil(width*.25), padY=Math.ceil(height*.25);
        room.canvas.width = width+2*padX;
        room.canvas.height = height+2*padY;
        uniforms.pad.value.set(padX/width,padY/height);
        paintRoom(room,width,height,padX,padY);
        paintedTheme=undefined;
        paintBed(bed,width);
        thicket(foreground,width,height);
        c.imageSmoothingEnabled = false;
        texture.dispose();
        creatures.dispose();
        outside.dispose();
        outside.needsUpdate=true;
        // Enough samples for a complete aquarium plus the outside shelf.
        renderer.setSize(width*2,height*2,false);
      } else if (theme===paintedTheme && view.settled && frame.now-lastDraw < 1/40 && frame.now !== lastDraw) return;
      if (theme!==paintedTheme) {
        paintBackdrop(background,theme);
        paintedTheme=theme;
        lastScenery=-Infinity;
        soften(blur,background.canvas,bed.canvas);
        still.dispose();
        still.needsUpdate=true;
      }
      const visitors=visibleVisitors(frame.now, (u,v) => {
        const pane=canvas.getBoundingClientRect();
        return { x:pane.left+pane.width*((u-view.x)*view.zoom+.5), y:pane.top+pane.height*((v-view.y)*view.zoom+.5) };
      });
      const poses=school.update(t.fish,visitors,frame.now,width/height);
      if (poses.size || frame.greetings?.length) frame.greetings=Array.from(poses,([id,pose])=>({id,...pose}));
      const target = view.follow ? poses.get(view.follow) ?? t.fish.find(f=>f.id===view.follow) : undefined;
      view.update(frame.now-lastDraw,target);
      // 확대하면 물고기에 초점이 간다. 바닥을 꾸미는 동안에는 놓을 자리와 장식이 보여야 하므로 그대로 둔다.
      const near=!view.cinema && isLandscaping(tool) ? 0 : Math.max(0,Math.min(1,(view.zoom-1.12)/.9));
      closeup=lastDraw<0 ? near : closeup+(near-closeup)*(1-Math.exp(-Math.max(0,Math.min(.15,frame.now-lastDraw))*10));
      if (Math.abs(near-closeup)<.004) closeup=near;
      // The shared tank sleeps after ten minutes. Animate water and fins locally
      // without changing growth, hunger, ripple lifetimes or the shared clock.
      if(frame.resting && lastDraw>=0) ambientOffset+=Math.max(0,frame.now-lastDraw);
      lastDraw = frame.now;
      const time=frame.time+ambientOffset;
      const light=frame.tankLight ?? initialLight;
      // 뒤쪽 풍경은 1초에 몇 점만 흔들린다. 물고기보다 절반만 자주 그려도 모습이 같고 일은 크게 준다.
      if (visitors.length || frame.now-lastScenery>=.045 || frame.now<=lastScenery) {
        lastScenery=frame.now;
        c.drawImage(background.canvas,0,0);
        if (theme==='abyss') deepDrifters(c,time,uniforms.jellies.value);
        drift(c,time);
        drawVisitors(c,frame.now,visitors);
        for(let i=0;i<edgePlants.length;i++)if(hasKelp(t,i)){
          const p=edgePlants[i];
          kelp(c,p.x*width,p.y*height,p.size*height,time,p.phase,p.shade);
        }
        for(let i=0;i<3;i++) {
          const a=time*(.16+i*.02)+i*4;
          const x=width*([.12,.87,.9][i]+.035*Math.sin(a));
          const y=height*([.36,.45,.32][i]+.049*Math.cos(a)+.009*Math.sin(a*10));
          jelly(c,x,y,a*10);
          if (theme!=='abyss') uniforms.jellies.value[i].set(x/width,y/height);
        }
        c.drawImage(bed.canvas,0,0);
        paintSandLife(c,t,time,poses,light.direction);
        paintGarden(c,t,width,time);
        texture.needsUpdate = true;
      }
      const dt = Math.max(0,Math.min(.1,frame.time - t.ticks/10));
      swimmers.clearRect(0,0,width,height);
      paintedTime=time;
      if (positions.size>t.fish.length+8) positions.clear();
      let neon = 0;
      for (const f of t.fish) {
        const pose=poses.get(f.id);
        const x = (pose?.x ?? f.x + f.vx*dt)*width;
        const y = (pose?.y ?? f.y + f.vy*dt)*height + Math.sin(time*2.7+f.id)*.77;
        const fish=pose ? {...f,face:pose.face} : f;
        if (!positions.has(f.id)) positions.set(f.id,new Vector3());
        positions.get(f.id)!.set(x,y,fish.face);
        const marked=!view.cinema && view.follow===f.id && !(view.labels && f.name);
        fishArt(swimmers,fish,x,y,time,marked);
        if (pose && pose.heart>0) {
          const offset=!view.cinema && view.labels && f.name ? 12/view.zoom : marked ? 7 : 0;
          greetingHeart(swimmers,x,y-17-offset,pose.heart);
        }
        if ((f.kind===0 || f.kind===19 || f.kind===22 || f.kind===26) && neon<uniforms.tetras.value.length)
          uniforms.tetras.value[neon++].set(x/width,y/height);
        if(!view.cinema && view.labels && f.name) {
          let tag=tags.get(f.id);
          if(!tag) {
            tag=document.createElement('span');
            tag.className='tank-name';
            canvas.parentElement?.appendChild(tag);
            tags.set(f.id,tag);
          }
          if(tag.textContent!==f.name) tag.textContent=f.name;
          tag.classList.toggle('tracking',f.id===view.follow);
          const tx=w*((x/width-view.x)*view.zoom+.5), ty=h*(((y-12)/height-view.y)*view.zoom+.5);
          tag.style.transform='translate('+snap(tx)+'px,'+snap(ty)+'px) translate(-50%,-100%)';
        }
      }
      for(const [id,tag] of tags) if(view.cinema || !view.labels || !t.fish.some(f=>f.id===id&&f.name)) {
        tag.remove();
        tags.delete(id);
      }
      animateWater(swimmers,width,height,t,time,frame.time,closeup);
      // 유리 바로 앞의 풀과 바위는 확대하면 지나쳐 들어간 것처럼 걷힌다.
      if (closeup<1) {
        swimmers.globalAlpha=1-closeup;
        paintFront(swimmers,width,time,height);
        swimmers.drawImage(foreground.canvas,0,0);
        swimmers.globalAlpha=1;
      }
      creatures.needsUpdate = true;
      const at=view.world(pointer.x,pointer.y);
      const inside=!view.cinema && at.x>=0 && at.y>=0 && at.x<=1 && at.y<=1 && pointer.x>=0;
      frame.floorCell=inside && isLandscaping(tool) ? placement(t,tool,at.x,at.y) : undefined;
      if(!view.cinema && isLandscaping(tool))floorGrid(swimmers,t,width,height,time,frame,frame.floorCell);
      if (inside && tool==='feed') {
        const px=Math.max(.06,Math.min(.94,at.x));
        const x = snap(px*width);
        const y = 10;
        for(let i=0;i<3;i++) dot(swimmers,'#fff6c8',x-2+i,y+i,5-i*2);
      }
      uniforms.windowLight.value=light.windowLight;
      uniforms.ambient.value=light.ambient;
      uniforms.ceiling.value=light.ceiling;
      uniforms.shade.value.fromArray(light.shade);
      uniforms.sunlight.value.fromArray(light.sunlight);
      uniforms.haze.value.fromArray(light.haze);
      uniforms.skyTop.value.fromArray(light.skyTop);
      uniforms.skyMid.value.fromArray(light.skyMid);
      uniforms.skyLow.value.fromArray(light.skyLow);
      uniforms.sun.value = light.sun;
      uniforms.dusk.value = light.dusk;
      uniforms.dawn.value = light.dawn;
      uniforms.direction.value = light.direction;
      uniforms.solarPhase.value = light.solarPhase;
      uniforms.cloud.value = light.cloud;
      uniforms.gain.value = light.gain;
      uniforms.rays.value = light.rays * light.windowLight * (light.effects?1:0);
      uniforms.warmth.value = light.warmth;
      uniforms.lamps.value = t.lamp ? 1 : 0;
      uniforms.seconds.value = time;
      let ring;
      for(let i=t.waves.length-1;i>=0;i--) if(t.waves[i].kind==='ring') {ring=t.waves[i];break;}
      if(ring)uniforms.impact.value.set(ring.x,ring.y,(frame.time-ring.born/10)/2.2);
      else uniforms.impact.value.z=-1;
      uniforms.aspect.value = width/height;
      uniforms.algae.value = Math.max(0,1-t.water/88);
      uniforms.tetraCount.value = neon;
      uniforms.zoom.value = view.zoom;
      uniforms.closeup.value = closeup;
      uniforms.anchor.value.set(view.x,view.y);
      const focus = view.cinema ? undefined : target ?? (inside ? at : undefined);
      uniforms.focus.value.set(focus?.x ?? -1,focus?.y ?? -1);
      let n = 0;
      for(const o of t.decor) if(o.kind==='lamp' || o.kind==='vent'){
        const {x,y,scale}=anchor(o,width,height);
        uniforms.orbs.value[n++].set(x/width,(y-(o.kind==='lamp'?6:22)*scale)/height);
      }
      if (t.care > 360) uniforms.orbs.value[n++].set(.49,floorY(1)-7/height);
      uniforms.lampCount.value = n;
      if (view.zoom<1) {
        vista ??= new WindowView();
        uniforms.panorama.value=vista.update(renderer,camera,light,light.effects ? frame.now : 0,width/height);
      }
      caustics.project(renderer,camera,light.effects ? time : 0);
      renderer.render(scene,camera);
    },
    resetView() { view.reset(); leave(); },
    dispose() {
      canvas.removeEventListener('wheel',scroll);
      canvas.removeEventListener('contextmenu',block);
      canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointerup',up);
      canvas.removeEventListener('lostpointercapture',cancel);
      canvas.removeEventListener('pointerleave',leave);
      for(const el of tags.values()) el.remove();
      vista?.dispose();
      caustics.dispose();
      outside.dispose();
      creatures.dispose();
      still.dispose();
      texture.dispose();
      shader.dispose();
      plane.dispose();
      renderer.dispose();
    },
  };
};
export default aquariumStage;
