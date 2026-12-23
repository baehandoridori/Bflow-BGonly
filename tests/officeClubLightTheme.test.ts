/**
 * 밝은 화면의 게임방 · 기록 · 경보(v1.170.0, 한솔 결정 4) — 글을 읽어 본다.
 *  - 게임방(로비 · 대기실 · 보드게임 · 카드게임의 둘레 · 결과 창 · 얼음땡 나가기), 기록 창, 사이렌 경보의 글 상자와 끄는 단추가
 *    다른 사무실 창과 같은 방식으로 밝은 화면을 따른다: 선택자는 [data-color-mode="light"] 를 앞에 붙인 같은 선택자, 색은 테마의 --color-*.
 *  - 게임판 그림(판 · 카드 · 천 · 판 위의 이름표와 말풍선 · 경기 효과)과 경보의 빨간 덮개, 기록의 지붕 그림 · 칭호 시안 모양은 그대로다.
 *  - 어두운 화면의 값은 그대로다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = (path: string) => readFileSync(`src/features/office/${path}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const LIGHT = '[data-color-mode="light"]';

/** 괄호 밖의 쉼표로만 나눈다(:is(a, b) 는 한 낱). */
function splitSelectors(list: string) {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === '(') depth += 1;
    else if (list[i] === ')') depth -= 1;
    else if (list[i] === ',' && depth === 0) { out.push(list.slice(start, i)); start = i + 1; }
  }
  out.push(list.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** 밝은 화면 규칙들: 선택자(쉼표로 나눈 낱낱)와 몸. */
function lightRules(text: string) {
  const rules: { selectors: string[]; body: string }[] = [];
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = splitSelectors(match[1]);
    if (selectors.some((s) => s.includes('data-color-mode'))) rules.push({ selectors, body: match[2] });
  }
  return rules;
}

const FILES = ['club/lobby.css', 'club/clubChat.css', 'club/table.css', 'club/club.css', 'ui/office-records.css', 'ui/bae-alarm.css'];

test('light-01: 게임방 · 기록 · 경보는 밝은 화면 규칙을 갖고, 모든 선택자가 [data-color-mode="light"] 로 시작한다(다른 사무실 창과 같은 방식)', () => {
  for (const path of FILES) {
    const rules = lightRules(css(path));
    assert.ok(rules.length >= 4, `${path}: 밝은 화면 규칙이 있다`);
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        assert.ok(selector.startsWith(LIGHT + ' '), `${path}: '${selector}' 는 ${LIGHT} 로 시작한다`);
        assert.doesNotMatch(selector, /data-color-mode='|data-color-mode="dark"/, `${path}: 값 비교는 밝은 화면 하나만`);
      }
    }
    assert.match(rules.map((r) => r.body).join('\n'), /var\(--color-bg-card\)/, `${path}: 바탕은 테마의 카드 색`);
    assert.match(rules.map((r) => r.body).join('\n'), /var\(--color-text-primary\)|--ink:rgb\(var\(--color-text-primary\)\)/, `${path}: 글은 테마의 글 색`);
  }
});

test('light-02: 창마다 바탕 · 글이 밝아진다 — 로비 · 대기실, 게임 위 줄 · 아래 줄 · 게임 방법 · 사람 표, 결과 창, 기록 창, 경보 글 상자 · 끄는 단추', () => {
  const has = (path: string, selector: string, prop: RegExp) => {
    const rule = lightRules(css(path)).find((r) => r.selectors.includes(`${LIGHT} ${selector}`));
    assert.ok(rule, `${path}: ${selector} 의 밝은 화면 규칙`);
    assert.match(rule.body, prop, `${path}: ${selector}`);
  };
  has('club/lobby.css', '.club-lobby', /background:rgb\(var\(--color-bg-card\)\)[\s\S]*color:rgb\(var\(--color-text-primary\)\)/);
  has('club/lobby.css', '.club-lobby', /--cl-line:rgb\(var\(--color-bg-border\)\)/);
  has('club/lobby.css', '.cl-seats li', /background:rgb\(var\(--color-bg-primary\)\)/);
  has('club/lobby.css', '.cl-room-banner', /background:rgb\(var\(--color-bg-primary\)\)/);
  has('club/table.css', '.bt-top', /background:rgb\(var\(--color-bg-card\)\)/);
  has('club/table.css', '.bt-dock', /background:rgb\(var\(--color-bg-card\)\)/);
  has('club/table.css', '.bt-guide', /background:rgb\(var\(--color-bg-card\)\)/);
  has('club/table.css', '.bt-player', /background:rgb\(var\(--color-bg-card\)\)/);
  has('club/table.css', '.bt-game', /--bt-sub:rgb\(var\(--color-text-secondary\)\)/);
  has('club/club.css', '.club-summary>div', /background:rgb\(var\(--color-bg-card\)\)/);
  has('club/club.css', '.club-summary .club-primary', /background:rgb\(var\(--color-accent\)\)/);
  has('ui/office-records.css', '.or-panel', /--paper:rgb\(var\(--color-bg-card\)\)[\s\S]*--ink:rgb\(var\(--color-text-primary\)\)[\s\S]*color-scheme:light/);
  has('ui/office-records.css', '.or-dismiss', /background:rgb\(var\(--color-bg-card\)\)/);
  has('ui/bae-alarm.css', '.bae-alarm-by', /background: ?rgb\(var\(--color-bg-card\)/);
  has('ui/bae-alarm.css', '.bae-alarm-stop', /background: ?rgb\(var\(--color-bg-card\)\)[\s\S]*color: ?rgb\(var\(--color-text-primary\)\)/);
});

test('light-03: 판 · 카드 · 천 · 판 위의 이름표 · 경기 효과 · 경보의 빨간 덮개 · 지붕 그림 · 칭호 시안 모양은 밝은 화면에서도 그대로다', () => {
  const art = /\.bt-view|\.ct-felt|\.ct-stage|\.ct-seats|\.bs-pc|\.gg-|\.rg-|\.freeze-label|\.match-fx|\.or-roof|data-record-look|\.or-title\b|\.bae-alarm(?![-\w])|\.bae-alarm-(edge|center|siren|lens|beam|rays|arrows|glyph)/;
  for (const path of FILES) {
    for (const rule of lightRules(css(path))) {
      for (const selector of rule.selectors) assert.doesNotMatch(selector, art, `${path}: '${selector}' 는 그림을 건드리지 않는다`);
    }
  }
  for (const path of ['cards/playing-card.css', 'cards/gang.css', 'cards/gang-cast.css', 'cards/regicide.css', 'cards/spectator-hands.css', 'cards/gang-ranks.css', 'cards/gang-show.css', 'club/freeze-signs.css', 'club/table-speech.css', 'club/match-fx.css', 'club/freeze.css']) {
    assert.doesNotMatch(css(path), /data-color-mode/, `${path}: 판 · 카드 그림은 밝은 화면 규칙이 없다`);
  }
});

test('light-04: 어두운 화면의 값은 그대로다', () => {
  assert.match(css('club/lobby.css'), /--cl-line:#343748; --cl-muted:#a2a7bf; --cl-purple:#b9a7ff; --cl-mint:#7ce2bf;/);
  assert.match(css('club/table.css'), /--bt-cream:#fff0ce; --bt-mint:#8fe9c7; --bt-lilac:#c5b5ff; --bt-sub:#a5a9bf; --bt-line:#393a4b;/);
  assert.match(css('club/table.css'), /\.bt-view\{[^}]*background:#172e2a/);
  assert.match(css('ui/office-records.css'), /--paper:#171a24;--well:#202431;--edge:#35394b;--soft:#a9b1c6;--ink:#f0f1f9;--mint:#84e1c3;--gold:#ffcf81;\s*color-scheme:dark/);
  assert.match(css('ui/bae-alarm.css'), /\.bae-alarm \{[^}]*background: radial-gradient\(ellipse at center, #490f2526 20%, #750a2045 65%, #c51632a6\)/);
  assert.match(css('ui/bae-alarm.css'), /\.bae-alarm-stop \{[^}]*background: #351d30;/);
});

test('light-05: 밝은 화면의 민트 · 금빛 글은 흰 바탕에서 읽힌다(대비 4.5 이상)', () => {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const light = FILES.map((path) => lightRules(css(path)).map((r) => r.body).join('\n')).join('\n');
  for (const ink of ['#0b7a5c', '#9a5d0a', '#7d4a08']) {
    assert.ok(light.includes(ink), `${ink} 를 쓴다`);
    assert.ok(contrast(ink, '#ffffff') >= 4.5, `${ink}: ${contrast(ink, '#ffffff').toFixed(2)}`);
  }
  assert.ok(contrast('#a32020', '#fdecec') >= 4.5, '오류 알림');
});
