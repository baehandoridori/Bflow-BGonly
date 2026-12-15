import * as T from 'three';
import type {GameState} from '../board/types.ts';
import {TableArt} from './TableArt.ts';
import {TableAvatar} from './TableAvatar.ts';

/** 한 방에서 한 번만 만들고, 판이 바뀌거나 드래그하는 동안만 그린다. */
export function createTable(canvas:HTMLCanvasElement,onPick:(cell:number)=>void,seat:number, chess:boolean){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.1,100);
 const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false});
 const hemi=new T.HemisphereLight(0xfff6ee,0xb19eb9,2.13);
 const key=new T.DirectionalLight(0xffe5ce,2.03);key.position.set(-5,10,4);
 const edge=new T.DirectionalLight(0xc4daff,.92);edge.position.set(3,3,-5);
 scene.add(hemi,key,edge);
 const art=new TableArt(scene);
 const ray=new T.Raycaster(),uv=new T.Vector2();
 const matPlane=new T.Plane(new T.Vector3(0,1,0),0),spot=new T.Vector3();
 const home=seat<0 ? Math.PI/2 : seat===1 ? Math.PI : 0;
 const players=[0,1].filter(i=>i!==seat).map(i=>new TableAvatar(i,chess ? i===0 : i===1));
 players.forEach(p=>scene.add(p.root));
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 let previousPly=-1;
 let onDraw:((rect:DOMRect)=>void)|null=null;
 let yaw=home,alt=1.02,scale=1,drawId=0,disposed=false;
 let down:{x:number;y:number;yaw:number;alt:number;drag:boolean}|null=null;
 function draw(){
   if(disposed)return;
   cancelAnimationFrame(drawId);
   const rect=canvas.getBoundingClientRect();
   if(!rect.width||!rect.height)return;
   camera.aspect=rect.width/rect.height;
   const dir=new T.Vector3(Math.sin(yaw)*Math.cos(alt),Math.sin(alt),Math.cos(yaw)*Math.cos(alt));
   const focus=new T.Vector3(Math.sin(yaw)*.58,0,Math.cos(yaw)*.58);
   const wide=art.wide;
   let dist=12, left=0, right=0, top=0, bottom=0;
   const project=(x:number,y:number)=>{
     left=Math.min(left,x);right=Math.max(right,x);
     top=Math.max(top,y);bottom=Math.min(bottom,y);
   };
   // 판의 모서리와 맞은편 좌석을 한 번에 담는다. 줌 전의 중심을 유지해야 드래그 중 판이 밀리지 않는다.
   camera.updateProjectionMatrix();
   for(let i=0;i<5;i++){
     camera.position.copy(dir).multiplyScalar(dist).add(focus);camera.lookAt(focus);camera.updateMatrixWorld();
     left=right=top=bottom=0;
     for(const x of [-4.74,4.74])for(const z of [-wide,wide]){
       const v=new T.Vector3(x,0,z).project(camera);
       project(v.x,v.y);
       // 옆자리에서 관전할 때 멀리 놓인 기물의 머리까지 들어와야 한다.
       if(chess){
         v.set(Math.sign(x)*3.82,1.76,Math.sign(z)*3.82).project(camera);
         project(v.x,v.y);
       }
     }
     for(const player of players)player.extent(camera,project);
     if(i===4)break;
     const ratio=Math.max((right-left)/1.89,(top-bottom)/1.87);
     dist=Math.min(65,Math.max(7,dist*(1+(ratio-1)*.76)));
   }
   camera.position.copy(dir).multiplyScalar(dist/scale).add(focus);camera.lookAt(focus);camera.updateMatrixWorld();
   camera.projectionMatrix.elements[8]+=(left+right)*.5;
   camera.projectionMatrix.elements[9]+=(top+bottom)*.5;
   camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
   const now=performance.now();
   let animating=art.tick(motion.matches?Infinity:now);
   for(const player of players)animating=player.update(now,yaw)||animating;
   renderer.render(scene,camera);
   onDraw?.(rect);
   if(animating)drawId=requestAnimationFrame(draw);
 }
 const resize=()=>{
   const rect=canvas.getBoundingClientRect();
   renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));renderer.setSize(Math.max(1,Math.round(rect.width)),Math.max(1,Math.round(rect.height)),false);draw()
 };
 const observe=new ResizeObserver(resize);observe.observe(canvas);
 function cell(e:PointerEvent){
   const box=canvas.getBoundingClientRect();
   uv.set(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height);
   ray.setFromCamera(uv,camera);
   const hit=ray.intersectObjects(art.targets,false)[0];
   if(hit)return hit.object.userData.cell as number;
   return ray.ray.intersectPlane(matPlane,spot)?art.pick(spot.x,spot.z):-1;
 }
 function start(e:PointerEvent){
   if(e.button!==0&&e.button!==2)return;
   down={x:e.clientX,y:e.clientY,yaw,alt,drag:false};
   canvas.setPointerCapture(e.pointerId);
 }
 function move(e:PointerEvent){
   if(!down){const v=cell(e);canvas.style.cursor=v>=0?'pointer':'grab';if(art.hover(v))draw();return}
   const dx=e.clientX-down.x,dy=e.clientY-down.y;
   if(Math.hypot(dx,dy)>4)down.drag=true;
   if(!down.drag)return;
   yaw=down.yaw-dx*.006;alt=Math.max(.62,Math.min(1.48,down.alt+dy*.006));
   art.hover(-1);canvas.style.cursor='grabbing';draw();
 }
 function release(e:PointerEvent){
   const tap=down&&!down.drag;down=null;canvas.style.cursor='grab';
   if(!tap||e.button!==0)return;
   const id=cell(e);if(id>=0)onPick(id);
 }
 function zoom(d:number){scale=Math.max(.68,Math.min(1.72,scale+d*.10));draw()}
 function wheel(e:WheelEvent){e.preventDefault();zoom(-Math.sign(e.deltaY))}
 function cancel(){down=null;art.hover(-1);draw()}
 function leave(){if(!down&&art.hover(-1))draw()}
 canvas.addEventListener('pointerdown',start);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',release);
 canvas.addEventListener('wheel',wheel,{passive:false});canvas.addEventListener('pointercancel',cancel);canvas.addEventListener('pointerleave',leave);
 resize();
 return {
    watchFace(index:number,show:(face:{x:number;y:number;half:number})=>void){
      const player=players.find(p=>p.seat===index);
      if(!player)return;
      onDraw=rect=>show(player.face(camera,rect));
      onDraw(canvas.getBoundingClientRect());
      return ()=>{onDraw=null};
    },
    paint(s:GameState,selected:number,mine:boolean,moves:number[],people:{id:string;avatar?:string}[]){
      for(const player of players){
        const person=people[player.seat];
        player.root.visible=!!person;
        if(person)player.setPlayer(person,draw);
        player.turn(s.winners===null&&player.seat===s.turn,previousPly>=0&&previousPly!==s.ply&&!motion.matches);
      }
      previousPly=s.ply;
      art.rebuild(s,selected,mine,moves);draw();
    },
    turn(d:number){yaw+=d*Math.PI/8;draw()},zoom,reset(){yaw=home;alt=1.02;scale=1;draw()},
    dispose(){
      disposed=true;observe.disconnect();cancelAnimationFrame(drawId);
      canvas.removeEventListener('pointerdown',start);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',release);
      canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('pointercancel',cancel);canvas.removeEventListener('pointerleave',leave);
      players.forEach(p=>p.dispose());art.dispose();renderer.dispose();
    }
 };
}
