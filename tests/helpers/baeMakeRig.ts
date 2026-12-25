/**
 * BAE경 만들기 상태(useBaeMake · useBaeAfter · useBaeUpscale · useBaeTools · useBaeMarks)를 화면 없이 그대로 돌리는 틀.
 * 진짜 코드를 한 묶음으로 읽고, 그림판 · 엔진 · 통로 · 알림만 흉내로 바꾼다. 부를 때마다 새로 켠 앱과 같다 (초안은 world 가 들고 있어 껐다 켠 것도 볼 수 있다).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

export interface MakeWorld {
  toasts: [kind: string, text: string][];
  /** 돈이 드는 부름: ['order', 작업, 고칠 말] · ['draw', 작업, 종류] · ['edit', 작업, 범위] */
  calls: [what: string, job: string, extra: unknown][];
  /** 걸리는 시간 (밀리초) */
  wait: { prepare: number; thumbs: number; marked: number; order: number; draw: number; edit: number; up: number; mend: number; draftSave: number };
  fail: { order?: string; draw?: string; edit?: string; save?: string; list?: boolean; print?: boolean; mend?: string; set?: string };
  listeners: Set<(p: any) => void>;
  aborts: string[]; tools: string[]; saved: string[]; drafts: any[]; sets: any[]; kits: string[];
  /** 내 기록에 있는 줄 */
  rows: any[];
  /** 이 PC 에 없는 파일 이름, 이 PC 에서 읽은 파일 이름 */
  noLocal: string[]; read: string[];
  /** PD 를 못 불러서 적은 말 그대로 그린 것 */
  raw: boolean;
  /** 끼우기가 표시와 떨어진 자리에도 붙였다 */
  apart: boolean;
  /** 마지막으로 보낸 것 */
  lastOrder: any; lastDraw: any; lastEdit: any;
  draft: any; running: { id: string; off?: boolean } | null; prepared: number;
  /** 화면에 있는 그림판에 무엇이 그려져 있나 */
  drawn: boolean;
  /** 마지막 알림의 단추 (되돌리기) */
  act: { label: string; onClick(): void } | null;
  /** 그 작업 폴더에 남긴 재료 한 벌 · 기록에 고쳐 적은 것 */
  kitBoxes: Record<string, any>; patches: any[];
}
const fresh = (): MakeWorld => ({
  toasts: [], calls: [], wait: { prepare: 0, thumbs: 0, marked: 0, order: 0, draw: 0, edit: 0, up: 0, mend: 0, draftSave: 0 }, fail: {}, listeners: new Set(), aborts: [], tools: [], saved: [], drafts: [], sets: [], kits: [],
  rows: [], noLocal: [], read: [], raw: false, apart: false, lastOrder: null, lastDraw: null, lastEdit: null,
  draft: null, running: null, prepared: 0, drawn: true, act: null, kitBoxes: {}, patches: [],
});
const g = globalThis as any;
export const world: MakeWorld = (g.__bae = fresh());
/** 한 시험이 끝난 뒤 다음 시험을 위해 (듣는 사람은 그대로 둔다: 앱을 끄지 않았다) */
export function clearWorld() { const { listeners } = world; Object.assign(world, fresh(), { listeners }); }

g.window = globalThis; g.document = { hidden: false }; g.__glob = () => ({});
const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, String(v)); }, removeItem: (k: string) => { kept.delete(k); }, clear: () => kept.clear() } });
export const revoked: string[] = []; let urls = 0;
URL.createObjectURL = () => `blob:${++urls}`; URL.revokeObjectURL = (u: string) => { revoked.push(u); };
g.createImageBitmap = async () => ({ width: 2048, height: 1152, close() {} });
g.Image = class { src = ''; naturalWidth = 1024; naturalHeight = 576; async decode() { /* 다 읽었다 */ } };

const W = 'const W=globalThis.__bae;const nap=(ms)=>new Promise((r)=>setTimeout(r,ms));';
const STUB: Record<string, string> = {
  sonner: `${W}const say=(k)=>(t,o)=>{W.toasts.push([k,t]);W.act=o?.action??null;};export const toast=Object.assign(say('toast'),{error:say('error'),warning:say('warning'),success:say('success'),message:say('message')});`,
  engines: `${W}export const baeAutoSwatches=async()=>[];export const baePlaceColors=async()=>[];export const baeFinishPicture=async(b)=>({blob:b,alt:null,info:null,note:''});export const baeDenoise=async(b)=>({blob:b,info:{sec:1}});
    export const baeMend=async()=>{await nap(W.wait.mend);if(W.fail.mend)throw new Error(W.fail.mend);return {blob:new Blob(['mended'],{type:'image/png'}),inside:8.2,outside:0,...(W.apart?{apart:true}:{}),areas:[]};};export const baeDiffPicture=async()=>({blob:new Blob(['diff']),inside:8,outside:0});`,
  image: `export const normalizeSrc=async(f)=>({src:typeof f==='string'?f:'data:image/png;base64,AA==',img:{naturalWidth:2048,naturalHeight:1152}});`,
  board: `const W=globalThis.__bae;export const createBoard=(o)=>{let r='16:9';let rev=1;const turn=()=>{rev++;o?.onChange?.();};
    const b={lines:[],bg:null,un:null,under:()=>b.un,setUnder:async(v)=>{b.un=!!v;},hasBg:()=>!!b.bg,clearBg:()=>{b.bg=null;turn();},rev:()=>rev,guide:()=>({}),tilt:()=>0,ratio:()=>r,setRatio:(v)=>{r=v;},hasContent:()=>W.drawn,noteCount:()=>0,previewDataUrl:()=>'data:image/jpeg;base64,RR',ui:()=>({photoLike:false}),setPlaceColors(){},setGuideType(){},setGuideParam(){},
      serialize:async()=>({ratio:r,mode:'rough',bg:b.bg,paint:null,notes:[...b.lines],guide:{},tilt:0}),restore:async(d)=>{b.lines=[...(d?.notes??[])];b.bg=d?.bg??null;if(d?.ratio)r=d.ratio;turn();},stroke:()=>{b.lines.push(rev);turn();}};W.board=b;return b;};`,
  inputs: `${W}export const createInputsCache=()=>({});
    export const prepareInputs=async(from)=>{W.prepared++;await nap(W.wait.prepare);return {rough:{small:'data:rough',annotated:null,orig:null,notesText:'',noteCount:0,key:'k',tilt:0},refs:[],refIds:(from?.refs??[]).map((r)=>r.id),base:{small:'b'},place:from?.bases?.length?{mode:'base',n:from.bases.length,painted:false,items:[],bases:[]}:null};};
    export const orderInputsOf=(i)=>i;export const libThumbs=async()=>{await nap(W.wait.thumbs);return {};};
    export const currentList=async()=>[{blob:new Blob(['x'])}];export const listPngBytes=async()=>{if(W.fail.list)throw new Error('그림을 못 읽음');return [new Uint8Array([1,2,3])];};
    export const makeItem=async()=>({small:'data:image/jpeg;base64,AA',blob:new Blob(['ref'],{type:'image/png'})});export const scaled=(b)=>b;export const makeCanvas=()=>({getContext:()=>null});
    export const fit=(w,h)=>[w,h];export const dims=(c)=>[c.width,c.height];export const loadImg=async()=>({naturalWidth:2048,naturalHeight:1152});export const toBlob=async()=>new Blob(['x']);`,
  markImage: `${W}const on=(o)=>o?.length?'+'+o.length:'';export const markedFrom=async(_s,_m,o)=>{await nap(W.wait.marked);return 'data:image/jpeg;base64,'+(o?.length?'MK'+on(o):'AA');};export const drawMarked=(_i,_w,_h,m,o)=>'data:image/jpeg;base64,'+(m.length?'BB':'AA')+on(o);
    export const inkBitmap=async()=>({close(){}});export const paintedPng=async()=>new Uint8Array([7,7]);
    export const pngBytes=async(b)=>new Uint8Array([9,...new Uint8Array(await b.arrayBuffer())]);export const peekMarks=async()=>new Blob(['peek'],{type:'image/png'});`,
  store: `${W}
    const paid=async(what,id,extra,ms,why,ok)=>{W.calls.push([what,id,extra]);const run={id};W.running=run;await nap(ms);if(run.off)return{ok:false,aborted:true,message:'그만뒀어요.',code:null};if(why)return{ok:false,aborted:false,message:why,code:null};return ok();};
    const stop=async(id)=>{W.aborts.push(id);if(W.running?.id!==id)return false;W.running.off=true;return true;};
    const gw={
      order:(q)=>{W.lastOrder=q;return paid('order',q.jobId,q.revise?.text??null,W.wait.order,W.fail.order,()=>({ok:true,promptText:'그려라',manualPicks:q.manualPicks,costUsd:0.03,sec:17,
        order:{summary:'요약',notes:[],raw:'',prompt:'p',picks:[],refIds:q.inputs?.refIds??[],reason:'',cost:null,doneMsg:'',dirty:false,revisions:[],revTexts:[],carried:[],roughKey:'',manualVer:'',blocksVer:'',rulesKo:'',director:null,place:q.inputs?.place??null,tilt:0}}));},
      draw:(q)=>{W.lastDraw=q;return paid('draw',q.jobId,q.kind,W.wait.draw,W.fail.draw,()=>({ok:true,jobId:q.jobId,png:new Uint8Array([1]),w:2048,h:1152,sec:30,costUsd:0.1,model:'img',finish:false}));},
      editDraw:(q)=>{W.lastEdit=q;return paid('edit',q.jobId,q.edit.scope,W.wait.edit,W.fail.edit,()=>({ok:true,jobId:q.jobId,png:new Uint8Array([1]),w:2048,h:1152,sec:25,costUsd:0.07,model:'img',heard:'그렇게 알아들었어요.',raw:!!W.raw}));},
      editAbort:stop,abort:stop,onProgress:(cb)=>{W.listeners.add(cb);return()=>W.listeners.delete(cb);},
      kitSave:async(id,_at,kit)=>{W.kits.push(id);W.kitBoxes[id]=structuredClone(kit);return true;},kitLoad:async(id)=>W.kitBoxes[id]??null,draftSave:async(d)=>{await nap(W.wait.draftSave);W.draft=JSON.parse(JSON.stringify(d));W.drafts.push(W.draft);return true;},draftLoad:async()=>W.draft,localFile:async(id,name)=>{W.read.push(name);return W.noLocal.includes(name)?null:new Uint8Array([1]);},
      toolJob:async(q)=>{W.tools.push(q.label);return{ok:true,jobId:q.jobId,w:3840,h:2160};},resultSet:async(q)=>{W.sets.push(q);return W.fail.set?{ok:false,aborted:false,message:W.fail.set,code:null}:{ok:true,result:q.inset?{finish:{inset:q.inset}}:{},images:{}};},saveFolder:async()=>'그림',
      saveAuto:async(id,name)=>{if(W.fail.save)throw new Error(W.fail.save);W.saved.push(name);return name;},jobPatch:async(id,status,p)=>{if(W.fail.patch)throw new Error(W.fail.patch);W.patches.push({id,status,...p});return true;},
    };
    export const baeGw=()=>gw;const st={row:()=>undefined,keyStatus:{hasKey:true},access:{canUse:true}};export const useBaeStore=Object.assign((f)=>f?f(st):st,{getState:()=>st});`,
  jobs: `const W=globalThis.__bae;const s={get rows(){return W.rows;},details:{},load:async()=>{},putLocal(j){W.rows=W.rows.map((r)=>r.id===j.id?j:r);}};export const useBaeJobs=Object.assign((f)=>f?f(s):s,{getState:()=>s,setState(){}});export const visibleBaeJobs=()=>W.rows;`,
  angleAccess: `export const baeAngleGw=()=>({draw:async()=>({ok:false,aborted:true,message:'x'}),abort:async()=>false});`,
  modelAccess: `${W}export const baeModels=()=>({status:async()=>({models:[]}),ensure:async()=>{},onProgress:()=>()=>{}});export const baeWebGpu=async()=>({ok:true});
    export const baeRunUpscale=async(m,src,on)=>{await nap(W.wait.up);on(1,1);return{blob:new Blob(['big'],{type:'image/png'}),w:3840,h:2160,ep:'webgpu',fellBack:false};};`,
  app: `export const useAppStore={getState:()=>({setView(){}})};`,
};
const FAKE: Record<string, string> = {
  sonner: 'sonner', '../engines': 'engines', '../make/board/image': 'image', '../make/board': 'board', '../make/inputs': 'inputs', '../make/markImage': 'markImage', '../useBaeStore': 'store', './useBaeJobs': 'jobs', '../angleAccess': 'angleAccess', '../modelAccess': 'modelAccess',
  '@/stores/useAppStore': 'app',
};
const SRC = path.resolve('src'); const req = createRequire(path.resolve('package.json'));
const fileOf = (base: string) => ['', '.ts', '.tsx', '/index.ts'].map((x) => base + x).find((p) => existsSync(p) && statSync(p).isFile());
const S = './src/features/bae-gyeong/state/';
const ENTRY = ['useBaeMake', 'useBaeAfter', 'useBaeUpscale', 'useBaeTools', 'useBaeMarks', 'baeViewModel', 'useBaeFix', 'fixPlan', 'placeName', 'matView', 'pickFor', '../pick/usePick', 'useBaeAngle', 'useBaeTeam', 'useBaeLine', 'lookViews', 'useBaeReviews', 'keepReview', 'bookMarks'].filter((n) => existsSync(`${S}${n}.ts`));

let bundle: Promise<string> | null = null;
/** 새로 켠 앱 한 벌 (묶는 것은 한 번, 읽을 때마다 새 상태). 앞에 켠 앱은 꺼진 것이라 걸어 둔 시계가 울리지 않는다: 늦은 초안 저장이 다음 시험의 초안을 덮지 않게. */
export async function startApp(): Promise<any> {
  const code = await (bundle ??= pack()); g.__baeApp = ++urls; return import(`data:text/javascript;base64,${code}#${urls}`);
}
const WINDOW = 'const __me=globalThis.__baeApp;const window=Object.create(globalThis,{setTimeout:{value:(f,ms)=>globalThis.setTimeout(()=>{if(globalThis.__baeApp===__me)f();},ms)}});';
async function pack(): Promise<string> {
  const r = await build({
    stdin: { contents: ENTRY.map((n) => `export * from '${S}${n}.ts';`).join('\n'), resolveDir: process.cwd(), loader: 'ts', sourcefile: 'rig.ts' },
    bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error', loader: { '.css': 'empty', '.jpg': 'empty', '.png': 'empty' }, banner: { js: WINDOW },
    plugins: [{
      name: 'bae-rig', setup(b) {
        b.onResolve({ filter: /.*/ }, (a) => {
          const fake = FAKE[a.path]; if (fake) return { path: fake, namespace: 'bae-rig' };
          if (a.path.startsWith('@/')) return { path: fileOf(path.join(SRC, a.path.slice(2))) };
          return a.path.startsWith('.') || a.kind === 'entry-point' ? undefined : { path: req.resolve(a.path) };
        });
        b.onLoad({ filter: /.*/, namespace: 'bae-rig' }, (a) => ({ contents: STUB[a.path], loader: 'js' }));
        b.onLoad({ filter: /useBaeMake\.ts$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replaceAll('import.meta.glob(', 'globalThis.__glob('), loader: 'ts' }));
      },
    }],
  });
  return Buffer.from(r.outputFiles[0].text).toString('base64');
}

export const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(ok: () => unknown, what = '기다리던 것'): Promise<void> {
  for (let i = 0; i < 1500; i++) { if (ok()) return; await nap(2); }
  throw new Error(`${what}이(가) 오지 않았다`);
}
let seq = 0;
export const pin = (say: string, more: object = {}) => ({ id: `m${++seq}`, kind: 'pin', x: 0.5, y: 0.5, say, ...more });
export const doneRecord = (id = '11111111-1111-4111-8111-111111111111', more: object = {}): any => ({
  id, userId: 'u1', userName: '', kind: 'new', status: 'done', name: null, parentJobId: null,
  summary: { request: '', ratio: '16:9', tier: 'm', refNotes: [], picks: [] }, pd: { summaryKo: '요약', prompt: 'Aspect ratio 16:9. Room.', notesKo: [], reason: '', raw: '', revisions: [], revTexts: [], director: null },
  result: { w: 2048, h: 1152 }, images: {}, selfReview: null, stamp: null, stampAt: null, costUsd: 0, origin: '', appVersion: '', hidden: false,
  createdAt: '2026-12-24T00:00:00Z', finishedAt: null, updatedAt: '2026-12-24T00:00:00Z', ...more,
});
