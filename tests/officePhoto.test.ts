import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rmdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { officePhotoStamp, registerOfficePhotoIpc } from '../electron/officePhoto.ts';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
function register(folder:string) {
  const mainFrame = {};
  const actor = {userId:'u1',epoch:9};
  const session = { userId:'u1',epoch:9,access:{allowed:true} };
  const stats = { decodes:0, copies:0, clipboard:true, empty:false };
  let call!:(event:unknown, ...args:unknown[])=>Promise<unknown>;
  registerOfficePhotoIpc({
    ipc:{ handle(channel,fn){assert.equal(channel,'office-photo:save');call=fn} },
    getSessionOriginOrThrow:()=>actor,
    access:()=>session,
    fromScreen:event=>event===mainFrame,
    desktop:()=>folder,
    decode:()=>{
      stats.decodes++;
      return {getSize:()=>({width:1,height:1}),isEmpty:()=>stats.empty,toPNG:()=>png};
    },
    copy:()=>{
      stats.copies++;
      if(!stats.clipboard)throw new Error('clipboard unavailable');
      return true;
    },
  });
  function take(data:unknown=png,epoch:unknown=9,frame:unknown=mainFrame) {
    return call(frame,data,epoch) as Promise<{name:string|null;copied:boolean}>;
  }
  return {take,stats,actor,session};
}

test('사진은 출입 가능한 계정의 현재 세션과 메인 창에서만 받는다', async()=>{
  const {take,session,actor,stats}=register('');
  await assert.rejects(take(png,9,{}));
  await assert.rejects(take(png,10));
  await assert.rejects(take(png,'9'));
  session.access.allowed=false;
  await assert.rejects(take());
  session.access.allowed=true;
  session.epoch=8;
  await assert.rejects(take());
  session.epoch=9;
  actor.userId='u2';
  await assert.rejects(take());
  assert.equal(stats.decodes,0);
  assert.equal(stats.copies,0);
});

test('이미지를 열기 전에 PNG 형식과 크기를 확인하고 읽지 못한 그림은 복사하지 않는다', async()=>{
  const {take,stats}=register('');
  const large=Buffer.from(png);
  large.writeUInt32BE(0xffffffff,16);
  for(const invalid of [null,'bad',new Uint8Array(4),Buffer.alloc(png.length),large]) await assert.rejects(take(invalid));
  assert.equal(stats.decodes,0);
  stats.empty=true;
  await assert.rejects(take());
  stats.empty=false;
  const inconsistent=Buffer.from(png);
  inconsistent.writeUInt32BE(2,20);
  await assert.rejects(take(inconsistent));
  assert.equal(stats.copies,0);
});

test('메인이 정한 위치와 이름에 다시 인코딩한 PNG만 저장하고 복사 실패와 저장 실패를 구별한다', async t=>{
  const dir=await mkdtemp(path.join(process.cwd(),'.office-photo-test-'));
  t.after(async()=>{
    for(const name of await readdir(dir))await unlink(path.join(dir,name));
    await rmdir(dir);
  });
  const {take,stats}=register(dir);
  const extra=Buffer.concat([png,Buffer.from('unused metadata')]);
  const first=take(extra);
  await assert.rejects(take(),/이전 사진/);
  const saved=await first;
  assert.equal(saved.copied,true);
  assert.match(saved.name!,/^Bflow-Office-\d{8}-\d{6}-[0-9a-f]{8}\.png$/);
  assert.deepEqual(await readFile(path.join(dir,saved.name!)),png);
  stats.clipboard=false;
  const again=await take();
  assert.ok(again.name && again.name!==saved.name);
  assert.equal(again.copied,false);
  assert.equal((await readdir(dir)).length,2);
  const missing=register(path.join(dir,'missing'));
  assert.deepEqual(await missing.take(),{name:null,copied:true});
  missing.stats.clipboard=false;
  assert.deepEqual(await missing.take(),{name:null,copied:false});
});

test('사진 파일 이름의 시각은 한국 시각이라 새벽 사진도 그날 날짜다', () => {
  // 2026-12-18 01:30 (한국) = 2026-12-17 16:30 (세계 표준시)
  assert.equal(officePhotoStamp(Date.UTC(2026, 11, 17, 16, 30, 5)), '20261218-013005');
  // 2026-12-18 23:59:59 (한국) = 2026-12-18 14:59:59 (세계 표준시)
  assert.equal(officePhotoStamp(Date.UTC(2026, 11, 18, 14, 59, 59)), '20261218-235959');
});
