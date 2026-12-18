import { randomUUID } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import path from 'node:path';

type Session = { userId: string; epoch: number };
type PhotoImage = {
  isEmpty(): boolean;
  getSize(): {width:number; height:number};
  toPNG(): Buffer;
};
type PhotoDeps<Image extends PhotoImage> = {
  ipc: { handle(channel:string, handler:(event:unknown, ...args:unknown[]) => Promise<unknown>):void };
  getSessionOriginOrThrow(): Session;
  access(): (Session & {access:{allowed:boolean}}) | null;
  fromScreen(event:unknown):boolean;
  desktop():string;
  decode(png: Buffer): Image;
  copy(image: Image):boolean;
};

const signature = Buffer.from([137,80,78,71,13,10,26,10]);
const invalid = '사진 형식이나 크기를 확인해 주세요.';

/** PNG 헤더에서 먼저 크기를 제한한다. 원본 바이트는 파일로 내보내지 않는다. */
function checkPhoto(png:unknown) {
  if (!(png instanceof Uint8Array) || png.length<45 || png.length>32*1024*1024) throw new Error(invalid);
  const bytes=Buffer.from(png);
  if (!bytes.subarray(0,8).equals(signature) || bytes.readUInt32BE(8)!==13 || bytes.toString('ascii',12,16)!=='IHDR') throw new Error(invalid);
  const width=bytes.readUInt32BE(16), height=bytes.readUInt32BE(20);
  if (!width || !height || width>8192 || height>8192 || width*height>32*1024*1024) throw new Error(invalid);
  return {bytes,width,height};
}

/** 파일 이름의 시각은 한국 시각이다(서머타임이 없어 9시간을 더하면 된다). 세계 표준시로 적으면 새벽 0~9시 사진이 전날 날짜가 된다. */
export function officePhotoStamp(nowMs:number) {
  return new Date(nowMs+9*60*60*1000).toISOString().replace(/[-:]/g,'').slice(0,15).replace('T','-');
}

async function saveOnDesktop(folder:string, png:Buffer) {
  const stamp = officePhotoStamp(Date.now());
  const name = 'Bflow-Office-'+stamp+'-'+randomUUID().slice(0,8)+'.png';
  const file = path.join(folder,name);
  const output = await open(file,'wx',0o600);
  try {
    await output.writeFile(png);
    await output.close();
    return name;
  } catch(error) {
    await output.close().catch(()=>{});
    await unlink(file).catch(()=>{});
    throw error;
  }
}

/** 사무실 출입 권한은 메인의 세션으로 확인한다. 화면에서는 PNG 이외에 경로나 이름을 받지 않는다. */
export function registerOfficePhotoIpc<Image extends PhotoImage>(deps:PhotoDeps<Image>) {
  let busy=false;
  deps.ipc.handle('office-photo:save',async (event,png,epoch)=>{
    const origin=deps.getSessionOriginOrThrow(), access=deps.access();
    if (!deps.fromScreen(event) || !access?.access.allowed || !Number.isSafeInteger(epoch)
        || origin.userId!==access.userId || epoch!==origin.epoch || access.epoch!==origin.epoch) {
      throw new Error('사무실을 다시 열고 촬영해 주세요.');
    }
    if (busy) throw new Error('이전 사진을 저장하고 있어요.');
    busy=true;
    try {
      const {bytes,width,height}=checkPhoto(png);
      const image=deps.decode(bytes);
      const size=image.getSize();
      if (image.isEmpty() || size.width!==width || size.height!==height) throw new Error(invalid);
      let copied=false;
      try { copied=deps.copy(image); } catch { /* 클립보드를 쓰지 못해도 파일을 남긴다. */ }
      try {
        const name=await saveOnDesktop(deps.desktop(),image.toPNG());
        return {name,copied};
      } catch {
        return {name:null,copied};
      }
    } finally {
      busy=false;
    }
  });
}
