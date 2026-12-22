// node scripts/office-walk/build.cjs [배치·그림 파일이 있는 폴더]
// 읽기 전용 로컬 산책본. 개인 사무실 그림을 담으므로 배포 패키지에 넣지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { parseOfficeSavedLayout } = require('../../src/shared/officeLayout.ts');
const { parseOfficeSavedArt } = require('../../src/shared/officeArt.ts');
const root = path.resolve(__dirname, '../..');
const folder = process.argv[2] || path.join(process.env.APPDATA, 'Bflow-BGonly');
const out = path.join(root, 'output/pc');
const accounts = fs.readdirSync(folder).filter(name => /^office-layout\..+\.json$/.test(name));
if (accounts.length !== 1) throw Error('산책에 사용할 배치와 그림 한 쌍을 별도 폴더에 두고 해당 경로를 지정하세요.');
const load = name => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8').replace(/^\uFEFF/, ''));
const office = parseOfficeSavedLayout(load(accounts[0]));
const art = parseOfficeSavedArt(load(accounts[0].replace(/^office-layout\./, 'office-art.')));
if (!office || !art) throw Error('사무실 배치나 그림을 읽을 수 없습니다.');
// 좌석의 주인 계정과 명찰은 산책에 필요 없다. 내 책상은 mySeat와 가구 id로 연결된다.
for (const item of office.layout.props) delete item.seat;
// 이 미리보기의 두 출발점은 서교동 사무실의 왼쪽 유리문과 돌출부 앞이다.
function spaceAt(x,z) {
  return office.layout.rooms.find(r => r.rects.some(b => x>=b.x && x<b.x+b.w && z>=b.z && z<b.z+b.d));
}
const indoor = { x:.5, z:10.55, dir:'D' }, outdoor = { x:6.6, z:13.25, dir:'D' };
if (!spaceAt(indoor.x,indoor.z) || spaceAt(indoor.x,indoor.z).kind === 'terrace'
    || spaceAt(outdoor.x,outdoor.z)?.kind !== 'terrace'
    || !office.layout.wallItems.some(w=>w.kind==='door' && w.line===11 && w.from===0 && w.leaf==='glass')) {
  throw Error('현재 사무실의 유리문과 테라스 시작 위치를 먼저 확인하세요.');
}
const result = esbuild.buildSync({
  entryPoints:[path.join(__dirname,'walk.js')], bundle:true, format:'iife', platform:'browser',
  charset:'utf8', minify:true, write:false, legalComments:'inline',
  define:{'import.meta.env.DEV':'false', 'import.meta.env.PROD':'true', 'window.electronAPI':'undefined',
    localStorage:'localOnly','window.localStorage':'localOnly',sessionStorage:'localOnly','window.sessionStorage':'localOnly'},
  banner:{js:'const localOnly={length:0,key:()=>null,getItem:()=>null,setItem:()=>{},removeItem:()=>{}};'}
});
const code = result.outputFiles[0].text;
if (result.outputFiles.length !== 1 || /\b(localStorage|sessionStorage|electronAPI|supabase|indexedDB)\b/i.test(code)) {
  throw Error('외부 파일이나 저장소 연결을 확인하세요.');
}
const cover = path.join(root, 'output/check/BSeo14rear-wide.png');
const poster = fs.existsSync(cover) ? 'url(data:image/png;base64,'+fs.readFileSync(cover).toString('base64')+')' : 'linear-gradient(#425d88,#cd9277)';
const data = JSON.stringify({office,art,indoor,outdoor}).replaceAll('<','\\u003c');
const html = fs.readFileSync(path.join(__dirname,'walk.html'),'utf8')
  .replace('var(--poster)',()=>poster)
  .replace('<script id="local" type="application/json"></script>',()=>'<script id="local" type="application/json">'+data+'</script>')
  .replace('<script data-app></script>',()=>'<script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>');
fs.mkdirSync(out,{recursive:true});
for (const name of ['Bflow-Office-Walk','Terrace-Walk','Office-Terrace','Seogyo-Walk']) {
  fs.writeFileSync(path.join(out,name+'.html'),html);
}
console.log({rooms:office.layout.rooms.length, props:office.layout.props.length, drawings:art.arts.length, bytes:Buffer.byteLength(html)});
