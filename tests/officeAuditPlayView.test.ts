// 사무실 점검(play-b 갈래): 위쪽 단추 줄 · 게임 열기 · 사진 모드 · 경보 덮개 · 날씨 창 · 효과 표시의 자리 · 장외에서 돌아오기.
//  - ui-01: 게임 · 수족관 · 기록 · 사진 · 새 창은 제 클래스(office-bae-toggle)를 쓰고 .bae-menu 는 남긴다. '내 캐릭터'의 클래스는 그 단추 하나다
//    (옆 패널을 닫을 때 연 단추로 돌아가는 길이 그 클래스로 찾는다). '사진'에도 글자. 켜고 끄는 단추가 아니라 aria-pressed 는 없다.
//  - club-06: 게임을 열 수 없으면 까닭을 한 줄로(무대의 clubBlocked). 무대의 clubSit 은 그대로 조용히 거절한다(F 의 차례가 기댄다).
//  - deco-01-view: 꾸미기 패널의 날씨 단추는 DOM 을 찾아 누르지 않고 꾸미기 단추와 같은 함수로 꾸미기를 끝낸 뒤 날씨 창을 연다. 꾸미는 동안
//    날씨 단추는 숨는다(창은 닫는다).
//  - terr-11 · cross-16: 날씨 창 맨 아래 줄은 한솔이 고정한 시각 · 날씨가 '한솔이 접속해 있는 동안' 모두에게 간다고 말한다.
//  - terr-06 · cross-04 · cross-12 · cross-09 · gap-01: 사진 모드의 이름(원근 · 기울기 · 거리), '닫기', '찍기 전 시점으로', 저장 중에도
//    포커스가 남는 단추(aria-disabled), 위에 다른 창이 열려 있으면 Esc · Enter 를 건드리지 않음.
//  - play-07: 경보 덮개에 울린 사람. gap-02: 채팅 칸이 열리면 효과 표시가 그 위에 선다.
//  (gap-03 은 고치지 않는다 — 방구 공기에 모두 쓰러지는 것은 의도한 동작이다, 2026-12-18 한솔 확인)
//  - play-02: 장외에서 돌아오면 던져진 테라스의 문 안쪽에 선다. 날아가 있는 동안은 장난(들기 · 손잡기)을 받지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** 주석을 뺀 글(JSX 의 {/* … *\/} 는 {} 로 남는다). */
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const view = bare(read('src/features/office/OfficeView.tsx'));

const result = await build({
  stdin: { contents: `
    export {BaePhoto, photoDial, photoNearSpan} from './src/features/office/ui/BaePhoto';
    export {BaeAlarm} from './src/features/office/ui/BaeAlarm';
    export {officeWeatherNote} from './src/features/office/ui/OfficeWeatherPanel';
  `, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  packages: 'external', loader: { '.css': 'empty' }, alias: { '@': './src' },
});
const ui = { exports: {} as {
  BaePhoto: typeof import('../src/features/office/ui/BaePhoto.tsx').BaePhoto;
  photoDial: typeof import('../src/features/office/ui/BaePhoto.tsx').photoDial;
  photoNearSpan: typeof import('../src/features/office/ui/BaePhoto.tsx').photoNearSpan;
  BaeAlarm: typeof import('../src/features/office/ui/BaeAlarm.tsx').BaeAlarm;
  officeWeatherNote: typeof import('../src/features/office/ui/OfficeWeatherPanel.tsx').officeWeatherNote;
} };
new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), ui, ui.exports);
const { BaePhoto, photoDial, photoNearSpan, BaeAlarm, officeWeatherNote } = ui.exports;

test('ui-01: 게임 · 수족관 · 고양이 · 기록 · 사진 · 새 창은 제 클래스와 글자 단추 모양 — 내 캐릭터의 클래스를 빌리지 않고, 켜고 끄지 않으니 aria-pressed 가 없다', () => {
  const own = view.match(/<button [^\n]*className="office-bae-toggle bae-menu"[^\n]*/g) ?? [];
  assert.equal(own.length, 6);
  assert.ok(own.some(button => button.includes('activeStage.openAquarium()') && button.includes('수족관</button>')));
  for (const button of own) assert.doesNotMatch(button, /aria-pressed/, button);
  assert.doesNotMatch(view, /office-char-toggle bae-menu/);
  assert.equal(view.split('className="office-char-toggle"').length - 1, 1, '내 캐릭터 단추 하나 — 옆 패널을 닫으면 그리로 돌아간다');
  assert.match(view, /aria-label="사진 찍기" [^\n]*><Camera size=\{16\} aria-hidden\/>사진<\/button>/, '사진에도 글자');
  assert.match(view, /onClick=\{\(\)=>openClub\(activeStage\)\}><Gamepad2 size=\{16\} aria-hidden\/>게임<\/button>/);
  // (좁은 창 규칙은 .bae-menu 에 걸려 있고, 모양은 옆의 글자 단추와 같은 줄이다)
  const css = read('src/features/office/office.css');
  assert.match(css, /\.office-bae-toggle, \.office-together-toggle, \.office-deco-toggle, \.office-char-toggle, \.office-view-toggle \{ padding:6px 14px;/);
  assert.match(css, /\.office-bae-toggle:focus-visible, \.office-deco-toggle:focus-visible/);
  assert.match(css, /\[data-color-mode="light"\] :is\(\.office-stage, \.office-bae-toggle, /);
});

test('난간에서 보기는 테라스의 일반 조작이며 서교동 풍경 사진과 분리된다', () => {
  const guard = /const canWalkTerrace = ([^;]+);/.exec(view)?.[1] ?? '';
  assert.match(guard, /rooms\?\.\[roomAt\]\?\.kind === 'terrace'/);
  assert.doesNotMatch(guard, /showStreetCredit|canEdit/);
  for (const lock of ['!editing', '!photo', '!open']) assert.ok(guard.includes(lock));
  const button = view.slice(view.indexOf('{canWalkTerrace && activeStage && !lookingOut'), view.indexOf('<div className="office-toots">'));
  assert.match(button, /activeStage\.setFirstPerson\(!firstPerson\); focusStage\(\);/);
  assert.match(button, /firstPerson \? '3인칭으로' : '난간에서 보기'/);
  assert.match(view, /onFirstPerson: on => \{\s*setFirstPerson\(on\);\s*if \(on\) setSide\(current => current === 'view' \? null : current\);/);
  assert.ok(view.includes('firstPerson && !canWalkTerrace'));
  assert.ok(view.includes('showStreetCredit && canWalkTerrace'));
  assert.ok(/activeStage\.setFirstPerson\(false\);\s*setSide\(null\);\s*setLookout\(/.test(view));
  assert.match(read('src/features/office/ui/OfficeOptions.tsx'), /풍경 사진 보기/);
});

test('club-06: 게임을 열 수 없으면 까닭을 알린다 — 단추와 초대 모두. 무대의 clubSit 은 조용히 거절한다', async (t) => {
  assert.match(view, /const openClub = \(stage: OfficeStage\) => \{ if \(!stage\.clubSit\(\)\) say\(stage\.clubBlocked\(\) \|\| '지금은 게임을 열 수 없어요\.'\); \};/);
  assert.match(view, /if\(stage\.clubSit\(\)\)setJoinInvite\(invite\);\n\s*else say\(stage\.clubBlocked\(\)\|\|'지금은 게임을 열 수 없어요\.'\);/);
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true });
  t.after(() => run.stage.dispose());
  assert.equal(run.stage.clubBlocked(), '');
  run.deco.setOn(true);
  assert.equal(run.stage.clubBlocked(), '꾸미기를 끝낸 뒤에 게임을 열 수 있어요.');
  assert.equal(run.stage.clubSit(), false);
  run.deco.setOn(false);
  const lab = (run.stage as unknown as { lab: { launch(to: string, x: number, z: number, ix: number, iz: number, power: number): boolean } }).lab;
  assert.ok(lab.launch('u1', 7.5, 8.5, 0, 1, 1));
  assert.equal(run.stage.clubBlocked(), '사무실로 돌아온 뒤에 게임을 열 수 있어요.');
  assert.equal(run.stage.clubSit(), false);
});

test('deco-01-view: 날씨 단추는 꾸미기 단추와 같은 함수로 꾸미기를 끝내고 날씨 창을 연다 — 꾸미는 동안 날씨 단추는 숨는다', () => {
  assert.doesNotMatch(view, /\.click\(\)/, 'no synthetic press');
  assert.doesNotMatch(view, /querySelector<HTMLButtonElement>\('\.office-deco-toggle/);
  assert.match(view, /const toggleDeco = \(\) => \{ keepMyDesk\(\); store\?\.setOn\(!editing\); \};/);
  assert.match(view, /const finishDecoForWeather = \(\) => \{\n\s*if \(editing\) \{ pressed\(\{ detail: 1 \}\); toggleDeco\(\); \}\n\s*setWeatherAsk\(\(n\) => n \+ 1\);\n\s*\};/);
  assert.match(view, /<OfficeWeatherPanel canEdit=\{canEdit\} onSettle=\{focusStage\} hidden=\{editing \|\| !!habitat\} ask=\{weatherAsk\} lights=\{lightControls\}\/>/);
  assert.match(view, /<BaeStatus stage=\{activeStage\} covered=\{!!habitat\}\/>/);
  assert.match(bare(read('src/features/office/ui/BaeStatus.tsx')), /if \(covered\) return null;/);
  const panel = bare(read('src/features/office/ui/OfficeWeatherPanel.tsx'));
  assert.doesNotMatch(panel, /office:open-weather/, 'nobody sends that signal any more');
  assert.match(panel, /if \(hidden && open\) setOpen\(false\);/);
  assert.match(panel, /useEffect\(\(\) => \{\n\s*if \(hidden \|\| ask === asked\.current\) return;\n\s*asked\.current = ask;\n\s*setOpen\(true\);\n\s*\}, \[ask, hidden\]\);/);
  // 감출 때도 패널은 남는다(한솔의 날씨를 듣는 일 — 내리면 손님 화면이 자동 날씨로 돌아간다): 훅을 모두 부른 뒤에 아무것도 그리지 않는다
  const hooks = panel.lastIndexOf('useEffect('), gone = panel.indexOf('if (hidden) return null;');
  assert.ok(gone > hooks && hooks > 0);
  assert.match(panel, /useEffect\(\(\) => shareTerraceWeather\(canEdit, window\.electronAPI\), \[canEdit\]\);/);
});

test('terr-11 · cross-16: 날씨 창 맨 아래 줄 — 고정한 것은 한솔이 접속해 있는 동안 모두에게', () => {
  assert.equal(officeWeatherNote('auto', true, true), '날씨는 서울 시각 기준 30분마다 바뀌어요.');
  assert.equal(officeWeatherNote('auto', false, true), '날씨는 서울 시각 기준 30분마다 바뀌어요. 고정한 시각은 한솔이 접속해 있는 동안 모두에게 적용돼요.');
  assert.equal(officeWeatherNote('rain', true, true), '설정한 시간과 날씨는 한솔이 접속해 있는 동안 모두에게 적용돼요.');
  assert.equal(officeWeatherNote('auto', true, false), '날씨는 서울 시각 기준 30분마다 바뀌어요.');
  assert.equal(officeWeatherNote('auto', false, false), '한솔이 시각을 고정했어요. 날씨는 서울 시각 기준 30분마다 바뀌어요.');
  assert.equal(officeWeatherNote('snow', true, false), '한솔이 날씨를 고정했어요.');
  assert.equal(officeWeatherNote('snow', false, false), '한솔이 시각과 날씨를 고정했어요.');
  assert.match(bare(read('src/features/office/ui/OfficeWeatherPanel.tsx')), /<p className="office-weather-keys">\{officeWeatherNote\(mode, live, canEdit\)\}<\/p>/);
  assert.doesNotMatch(read('src/features/office/ui/OfficeWeatherPanel.tsx'), /관리자가 날씨를 고정했어요/);
});

test('terr-06 · cross-04 · cross-12 · cross-09: 사진 모드 — 시점 패널과 같은 이름 · 닫기 · 찍기 전 시점으로 · 저장 중에도 포커스가 남는 단추', () => {
  const stage = {
    photoView: () => ({ tilt: 30, fov: 0, near: 3, turn: 1 }), photoNearRange: () => ({ min: -6, max: 2 }),
    photoSet() {}, photoMode() {}, photoCanvas() { throw new Error(); },
  };
  const html = renderToStaticMarkup(React.createElement(BaePhoto, { stage: stage as never, exit: () => {} }));
  for (const [name, shown, spoken] of [['원근', '없음', '원근 없음'], ['기울기', '30°', '30도'], ['거리', '가까이 2단계', '가까이 2단계']]) {
    assert.ok(html.includes(`<span>${name}<b>${shown}</b></span>`), name);
    assert.ok(html.includes(`aria-label="${name}" aria-valuetext="${spoken}"`), name);
  }
  assert.match(html, /aria-label="거리" aria-valuetext="가까이 2단계" min="-4" max="2" step="1" value="2"/, 'the slider goes only as far as the stage can');
  assert.doesNotMatch(html, /화각|>줌</);
  assert.match(html, /aria-label="사진 모드 닫기" aria-keyshortcuts="Escape">[^]*?닫기 <kbd>Esc<\/kbd><\/button>/);
  assert.doesNotMatch(html, /종료/);
  assert.match(html, /title="사진 모드를 열기 전의 시점으로 돌아가요">찍기 전 시점으로<\/button>/);
  assert.doesNotMatch(html, /처음 시점/);
  assert.match(html, /class="bae-photo-shutter" aria-label="바로 촬영" aria-keyshortcuts="Enter" aria-disabled="false"/);
  assert.match(html, /aria-pressed="false" aria-disabled="false"><svg[^]*?3초 타이머<\/button>/);
  assert.doesNotMatch(html, / disabled=""/);
  const source = bare(read('src/features/office/ui/BaePhoto.tsx'));
  assert.match(source, /aria-disabled=\{busy\} onClick=\{\(\) => \{ if \(busy\) return; void shoot\(\); \}\}/);
  assert.match(source, /aria-disabled=\{busy\} onClick=\{\(\) => \{ if \(busy\) return; countdown\(\); \}\}/);
  const css = read('src/features/office/ui/bae-photo.css');
  assert.match(css, /\.bae-photo button:disabled, \.bae-photo button\[aria-disabled="true"\] \{ opacity:0\.65; cursor:progress; \}/);
  assert.match(css, /\.bae-photo-shutter:not\(:disabled, \[aria-disabled="true"\]\):hover/);
  // 값과 읽는 글
  assert.deepEqual(photoNearSpan(null), { min: -4, max: 4 });
  assert.deepEqual(photoNearSpan({ min: -2, max: 1 }), { min: -2, max: 1 });
  assert.deepEqual(photoNearSpan({ min: -9, max: 9 }), { min: -4, max: 4 }, 'never wider than the panel\'s own');
  assert.deepEqual(photoDial('near', { fov: 0, tilt: 30, near: -3 }, { min: -2, max: 1 }), { value: -2, shown: '멀리 2단계', spoken: '멀리 2단계' });
  assert.deepEqual(photoDial('near', { fov: 0, tilt: 30, near: 0 }), { value: 0, shown: '기본', spoken: '기본' });
  assert.deepEqual(photoDial('fov', { fov: 35, tilt: 30, near: 0 }), { value: 35, shown: '35', spoken: '원근 35' });
});

test('gap-01: 사진 모드 위에 다른 창이 열려 있으면 Esc · Enter 는 그 창의 것이다', () => {
  assert.match(view, /<BaePhoto stage=\{activeStage\} covered=\{open !== null\} exit=/);
  const source = bare(read('src/features/office/ui/BaePhoto.tsx'));
  // 덮여 있으면 막기(preventDefault) 전에 돌아간다 — Esc 는 보드 · 책상 창이 닫고, Enter 는 사진을 찍지 않는다
  assert.match(source, /if \(event\.code !== 'Escape' && !enter\) return;\n\s*if \(coveredRef\.current\) return;\n[^\n]*\n\s*event\.preventDefault\(\);/);
  assert.match(source, /const coveredRef = useRef\(covered\);\n\s*coveredRef\.current = covered;/);
  // (숫자 1~3 과 창을 여는 F 는 사진 모드에서 무대가 건너뛴다 — 묶음 A 의 terr-07, tests/officeAuditPlayKeys.test.ts)
});

test('cross-04: 칭호 미리보기를 끝내는 단추는 \'끝내기\'이고 무대 안에 있다(좁은 무대에서 오른쪽으로 비킨다)', () => {
  assert.match(view, />칭호 미리보기 끝내기<\/button>/);
  assert.doesNotMatch(view, /미리보기 종료/);
  const main = view.slice(view.indexOf('<div className="office-main"'), view.indexOf('{live.overlay}'));
  assert.ok(main.includes('className="or-dismiss"'), 'inside .office-main (ui/office-records.css: .office-main>.or-dismiss)');
  assert.equal(view.split('className="or-dismiss"').length - 1, 1);
});

test('play-07: 남이 울린 경보의 덮개에는 울린 사람이 있다 — 내가 울린 것에는 없다', () => {
  const by = renderToStaticMarkup(React.createElement(BaeAlarm, { onStop: () => {}, by: '민지' }));
  assert.match(by, /<p class="bae-alarm-by">민지 님이 울렸어요<\/p>/);
  const mine = renderToStaticMarkup(React.createElement(BaeAlarm, { onStop: () => {} }));
  assert.doesNotMatch(mine, /bae-alarm-by|울렸어요/);
  assert.match(mine, /경보 끄기/);
  assert.match(bare(read('src/features/office/ui/BaeStatus.tsx')), /\{hud\.alarm&&<BaeAlarm onStop=\{stop\} by=\{hud\.alarmBy\}\/>\}/);
  assert.match(read('src/features/office/render/OfficeStage.ts'), /this\.lab=new BaePlay\([^;]*,id=>this\.nameOf\(id\)\);/, 'the stage tells it the names');
});

test('gap-02: 채팅 칸이 열리면 효과 표시는 그 위에 선다(채팅 칸 뒤에 숨지 않는다)', () => {
  const css = read('src/features/office/ui/bae-status.css');
  assert.match(css, /\.bae-status \{\n\s*position:absolute;z-index:4;bottom:60px;/);
  assert.match(css, /\.office-main:has\(\.office-prompt:not\(:empty\)\) \.bae-status \{bottom:84px\}/, 'the F line alone: 84 px as before');
  assert.doesNotMatch(css, /:has\(\.office-prompt:not\(:empty\), \.office-chat-input\)/, 'not the F line\'s 84 px — that is where the chat box stands');
  // 채팅 칸: bottom 84px + 높이 48px = 132px → 그 위 8px. 못 보낸 까닭(한두 줄, 줄마다 18px + 틈 6px)이 붙으면 182px
  assert.match(css, /\.office-view \.office-main:has\(\.office-chat-input\) \.bae-status \{bottom:140px\}/);
  assert.match(css, /\.office-view \.office-main:has\(\.office-chat-note\) \.bae-status \{bottom:182px\}/);
  const live = read('src/features/office/office-live.css');
  assert.match(live, /\.office-chat-input \{ position:absolute; left:50%; bottom:84px; z-index:5;/, 'the numbers above follow this box');
  assert.match(live, /\.office-chat-field \.office-deco-input \{ flex:1 1 auto; min-width:0; height:30px;/);
});

test('cross-09: 게임 초대 줄의 누를 수 없는 단추(내 방 · 다 찬 방)는 aria-disabled — 꺼 버리지 않는다', () => {
  const people = read('src/features/office/render/officePeople.ts');
  assert.match(people, /button\.setAttribute\('aria-disabled',String\(invite\.mine \|\| full\)\);/);
  assert.doesNotMatch(people, /button\.disabled\s*=/);
  const live = read('src/features/office/office-live.css');
  assert.doesNotMatch(live, /\.office-board-invite:(disabled|enabled)/);
  assert.match(live, /\.office-board-invite\[aria-disabled="true"\] \{pointer-events:none;/);
});

test('play-11: 장외에서 돌아오면 던져진 테라스로 난 문의 안쪽에 선다 — 실내에서 던져졌으면 내 자리 곁, 내 자리가 없으면 처음 자리', async (t) => {
  const paint = { floor: '#8a6f5a', wall: '#cfc8ba' };
  const layout: OfficeLayout = {
    version: 1, spawn: { x: 1.5, z: 1.5, dir: 'D' },
    rooms: [
      { ...paint, id: 'in', name: '사무실', rects: [{ x: 0, z: 0, w: 12, d: 6 }] },
      { ...paint, id: 'out', name: '테라스', kind: 'terrace', rects: [{ x: 0, z: 8, w: 12, d: 12 }] },
    ],
    wallItems: [{ id: 'terrace-1', kind: 'terrace', side: 'S', line: 6, from: 4, to: 5.5, y0: 0, y1: 2.4 }],
    props: [{ id: 'p-1', kind: 'chair', x: 9, z: 2, rot: 0 }],
  };
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true }, layout);
  t.after(() => run.stage.dispose());
  const lab = (run.stage as unknown as { lab: { launch(to: string, x: number, z: number, ix: number, iz: number, power: number): boolean; readonly away: boolean } }).lab;
  const flyBack = (x: number, z: number) => {
    assert.ok(lab.launch('u1', x, z, 0, 1, 1));
    run.frames(240);
    assert.equal(lab.away, true);
    run.stage.backFromFlight();
    run.frames(1);
    return run.dev.stats().me;
  };
  const back = flyBack(8, 14);
  assert.ok(back.z < 6 && Math.abs(back.x - 4.75) <= 1.5, `beside the terrace door, inside: ${back.x}, ${back.z}`);
  const home = flyBack(8, 3);
  assert.deepEqual([home.x, home.z], [1.5, 1.5], 'no seat of mine: the first spot');
  run.deco.replace({ layout: run.deco.getState().deco.layout, mySeat: 'p-1' });
  const seat = flyBack(8, 3);
  assert.ok(Math.hypot(seat.x - 9.5, seat.z - 2.5) <= 2, `beside my seat: ${seat.x}, ${seat.z}`);
  // (예전에는 배치와 무관한 (0.5, 10.5) 근처였다)
  assert.doesNotMatch(read('src/features/office/render/OfficeStage.ts'), /officeNearestFreeShown\(this\.grid, ?this\.spaces, ?0, ?\.5, ?10\.5/);
});

test('얼음땡: 변기에 빠졌거나 장외로 날아가 있던 사람도 출발 자리에서 시작하고, 판 도중에 다른 자리로 옮겨지지 않는다(v1.175.0)', async (t) => {
  const layout: OfficeLayout = {
    version: 1, spawn: { x: 1.5, z: 1.5, dir: 'D' },
    rooms: [{ floor: '#8a6f5a', wall: '#cfc8ba', id: 'in', name: '사무실', rects: [{ x: 0, z: 0, w: 14, d: 12 }] }], wallItems: [], props: [],
  };
  const run = await runOfficeStage({ myId: 'u1', terracePreview: true }, layout);
  t.after(() => run.stage.dispose());
  type Lab = { flush(to: string, from: object, at: object, id: string): void; launch(to: string, x: number, z: number, ix: number, iz: number, power: number): boolean; readonly held: boolean };
  const lab = (run.stage as unknown as { lab: Lab }).lab;
  for (const go of [() => lab.flush('u1', { x: 5.5, z: 5.5, roll: 0 }, { x: 6.5, z: 5.5 }, 'wc'), () => lab.launch('u1', 5.5, 5.5, 0, 1, 1)]) {
    go(); run.frames(20);
    assert.equal(lab.held, true);
    const spots = run.stage.iceStart(1, ['u2', 'u1']);
    assert.ok(spots);
    assert.equal(lab.held, false, '바로 움직일 수 있다');
    run.frames(300);
    const me = run.dev.stats().me;
    assert.deepEqual([me.x, me.z], [spots[1].x, spots[1].z]);
    run.stage.iceStop(); run.frames(2);
  }
});

test('play-02: 날아가 있는 동안은 장난(들기 · 손잡기)을 받지 않는다 · 다시 움직인 소식이 비행을 끝낸다 · 무대가 포커스를 잃었는지 기구에 알린다', () => {
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /free: \(\) => [^\n]*&& !this\.holdingThing\(\) && !this\.lab\?\.flying,/);
  assert.match(stage, /if \(changed && event\.t === 'move'\) \{ const u = people\.linked\(event\.s\)\?\.u; if \(u\) this\.lab\?\.moved\(u\); \}/);
  assert.match(stage, /lab\?\.frame\(this\.walker,shown,this\.reduce,this\.deco\.getState\(\)\.edit\.on,this\.pace\.maxFps!==undefined\)/);
  // OFFICE_SKY 는 바탕색일 뿐이다(terr-02-comment): 바깥 풍경이 그 위를 덮는 때를 적는다
  assert.match(stage, /바깥 풍경\(하늘 · 원경 · 거리 —\n \* terraceView\.ts 의 실제 서교동 360° 풍경과 OfficeTerrace\.ts 의 거리\)/);
});
