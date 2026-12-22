// 점검(코덱스 v1.165~v1.168) 테라스 갈래의 화면 글과 자리:
//  - terr-04: 기록 창의 '예시 보기'는 가상 팀원의 숫자다 — 내 이름 · 내 캐릭터 · '내 기록' 머리글 옆에 두지 않는다(숫자는 그대로).
//  - cross-12: 기록 창의 머리 줄은 옆 패널과 같은 부품(DecoHead — 이름 + '닫기')이다. 그림 하나뿐인 X 가 아니다.
//  - cross-04: 사무실의 말 — '삭제' · '초기화' · '변경' · '종료' · '다시 실행' · '모션' · '이 브라우저'를 화면 글에 쓰지 않는다.
//    시점 패널은 한 화면 안에서 말투가 갈리지 않는다(이웃 글처럼 '~니다').
//  - cross-09: 쓸 수 없는 단추를 진짜로 끄지(disabled) 않는다(포커스가 문서 바닥으로 떨어져 다음 키가 무대로 샌다). 태그는 중괄호 · 따옴표를 건너뛰며 읽는다
//    — onClick={() => …} 의 '>' 에서 멈추면 그 뒤의 disabled 를 보지 못한다.
//  - terr-05: '칭호 미리보기'를 끝내는 단추는 아래 가운데의 운동 · 효과 표시와 겹치지 않는 자리(위쪽 가운데)에 있다. 무대가 좁으면(약 760px 아래)
//    왼쪽 위의 채팅 내역 · 펼친 날씨 창을 피해 같은 높이의 오른쪽에 선다(단추가 무대 안에 놓일 때 — 그 자리를 옮기는 것은 통합 단계의 몫이다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

// the example file imports without file endings (the app's bundler finds them; node does not), so it is bundled here
const bundle = await build({ entryPoints: ['src/features/office/ui/officeRecordExample.ts'], format: 'esm', platform: 'node', bundle: true, write: false });
const { example } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** the file without its comments (what is on the screen, not what is said about it) */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const RECORDS = 'src/features/office/ui/OfficeRecordPanel.tsx';
/** this lane's screens and the words they show */
const SHOWN = [RECORDS, 'src/features/office/ui/OfficeViewPanel.tsx', 'src/features/office/ui/OfficeTitle.tsx',
  'src/features/office/ui/officeRecordExample.ts', 'src/features/office/domain/officeRecordStats.ts'];

test('예시 보기: the example\'s numbers stand under 예시 기록 beside an example person, not beside my name and my character', () => {
  const panel = code(read(RECORDS));
  assert.match(panel, /const EXAMPLE_PERSON: Person = \{name:'예시 팀원'\};/, 'no picture of me: the silhouette');
  assert.match(panel, /const person=demo\?EXAMPLE_PERSON:\{name:name\|\|'나',avatar,prefix\};/);
  assert.match(panel, /<span>\{demo\?'예시 기록':'내 기록'\}<\/span>/);
  assert.equal(panel.split('<span>내 기록</span>').length - 1, 0, 'the head of the table never says 내 기록 under the example');
  // the line under my own records does not promise a comparison with real teammates
  assert.ok(!panel.includes('다른 팀원과의 비교는 위에서 예시를 선택하면'), 'the old promise');
  assert.match(panel, /아직 팀원과 비교하지는 않아요\./);
  // and the example's numbers are the same as before (only how they are labelled changed)
  assert.deepEqual(example.counts, { playSec: 32580, fart: 68, smoke: 23, throw: 27, thrown: 12, out: 4, chair: 16, alarm: 2, runSec: 525, liftSec: 212, graffiti: 8, note: 7 });
});

test('the records window: its head row is the side panels\' one — the name on the left, 닫기 on the right (Esc as well)', () => {
  const panel = code(read(RECORDS));
  assert.match(panel, /<DecoHead id="or-heading" title=\{<><Trophy size=\{20\}\/>사무실 기록<\/>\} onClose=\{onClose\}>/);
  assert.match(panel, /aria-labelledby="or-heading"/);
  assert.match(panel, /onCancel=\{e=>\{e\.preventDefault\(\);onClose\(\);\}\}/, 'Esc closes it the same way');
  assert.doesNotMatch(panel, /<X /, 'no picture-only close button');
  assert.doesNotMatch(panel, /aria-label="기록 닫기"/);
  const css = read('src/features/office/ui/office-records.css');
  assert.doesNotMatch(css, /\.or-close/);
  assert.match(css, /\.or-panel header>\.office-px-head \{flex:1;min-width:0;margin:0;gap:inherit\}/);
  // the head row spreads its things apart (office.css: justify-content:space-between) — the name takes the room, so 내 기록 · 예시 보기
  // stands beside 닫기 on the right, not alone in the middle of the row
  assert.match(css, /\.or-panel \.office-px-head>h2 \{margin-right:auto\}/);
});

test('the office\'s words on this lane\'s screens, and one way of speaking in the view panel', () => {
  for (const file of SHOWN) {
    const shown = code(read(file));
    for (const word of ['삭제', '초기화', '변경', '종료', '다시 실행', '모션', '이 브라우저', '치우기']) assert.ok(!shown.includes(word), `${file}: ${word}`);
  }
  assert.match(code(read(RECORDS)), /중간에 끝난 판은 제외해요\./);
  // 시점: its neighbours say '~니다' (자리 이름 · 이 PC에 저장됩니다), so do the lines added in v1.165
  const view = code(read('src/features/office/ui/OfficeViewPanel.tsx'));
  assert.doesNotMatch(view, /[가-힣]요[.!?]?["'<]/, 'no ~요 line among the ~니다 ones');
  assert.match(view, /title="시점과 방향, 거리를 처음 값으로 되돌립니다\. 마우스 휠 버튼을 눌러도 됩니다\."/);
  assert.match(view, />처음으로<\/button>/, '처음으로 stays 처음으로');
});

/** from i (an opening quote) to its closing quote, past escaped ones */
function stringEnd(text: string, i: number): number {
  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === '\\') j++;
    else if (text[j] === text[i]) return j;
  }
  return text.length;
}
/**
 * The attribute names written on each <button> · <input> · <select> · <fieldset> · <textarea> of a TSX text: what stands outside braces and quotes.
 * A '>' inside {…} or a string — the arrow of onClick={() => …} — does not end the tag (a plain [^>]* stops there and misses what follows it).
 */
function formTags(text: string): string[] {
  const tags: string[] = [], open = /<(?:button|input|select|fieldset|textarea)(?=[\s/>])/g;
  for (let m = open.exec(text); m; m = open.exec(text)) {
    let names = '', depth = 0;
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text[i];
      if (c === '"' || c === "'" || c === '`') { i = stringEnd(text, i); if (depth === 0) names += '""'; }
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (depth === 0 && c === '>') break;
      else if (depth === 0) names += c;
    }
    tags.push(names);
  }
  return tags;
}
const switchedOff = (text: string) => formTags(text).filter((names) => /(?:^|\s)disabled(?=[\s=/]|$)/.test(names));

test('no button on this lane\'s screens is switched off for real (a switched-off button drops the focus and the next key walks)', () => {
  // the check reads past an arrow and a '>' in a string (these went through the old pattern), wherever disabled stands …
  assert.equal(switchedOff('<button type="button" onClick={() => go()} disabled={busy}>열기</button>').length, 1);
  assert.equal(switchedOff('<button title={\'a > b\'} onClick={() => { if (ok) go(); }}\n  disabled>열기</button>').length, 1);
  assert.equal(switchedOff('<input type="range" onChange={(e) => set(+e.target.value)} disabled />').length, 1);
  assert.equal(switchedOff('<select disabled={!ok} onChange={(e) => pick(e.target.value)}>').length, 1);
  // … and does not take the way it should be done (aria-disabled, with the press asking the same) or the word in a string or an expression for it
  assert.equal(switchedOff('<button aria-disabled={!ok} onClick={() => { if (ok) go(); }}>열기</button>').length, 0);
  assert.equal(switchedOff('<button title="disabled" onClick={() => setOff(disabled)}>열기</button>').length, 0);
  for (const file of [RECORDS, 'src/features/office/ui/OfficeViewPanel.tsx', 'src/features/office/ui/OfficeTitle.tsx']) {
    const shown = code(read(file));
    assert.ok(formTags(shown).length > 0, `${file}: it has buttons to look at`);
    assert.deepEqual(switchedOff(shown), [], file);
  }
});

test('the button that ends the title preview is at the top, away from the workout and effect display at the bottom — and on a narrow stage at the right, away from the chat lines', () => {
  const css = read('src/features/office/ui/office-records.css'), status = read('src/features/office/ui/bae-status.css');
  const rule = (text: string, selector: string) => new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')} ?\\{([^}]*)\\}`).exec(text)?.[1] ?? '';
  const dismiss = rule(css, '.or-dismiss'), shown = rule(status, '.bae-status');
  assert.match(shown, /bottom:60px/, 'the display stays at the bottom middle (and climbs to 84px over the F line and the chat box)');
  assert.match(dismiss, /position:absolute;top:96px;left:50%;transform:translateX\(-50%\)/);
  assert.doesNotMatch(dismiss, /bottom:/, 'not at the bottom any more');
  // a narrow stage (the new window goes down to 280px): the middle meets the chat lines and the open weather card at the top left, so it
  // stands at the right at the same height (under the button row, and under the air display that comes to the right on a narrow stage).
  // The width asked is the stage's (.office-main), by no name: two rules give .office-main a name, and only the one read last stays.
  assert.match(css, /\n@container \(max-width:760px\)\{\.office-main>\.or-dismiss\{left:auto;right:12px;transform:none\}\}\n/);
  assert.match(status, /\.office-view \.office-main:has\(\.office-actions\) \.office-air \{top:54px;left:auto;right:12px;transform:none;/,
    'the air display on a narrow stage ends above 96px (54px and one line)');
});
