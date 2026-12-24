import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

/**
 * 잡히지 않은 오류가 나면 화면 아래에 뜨는 빨간 글. 화면이 뜨기 전에도 보여야 해서 React 밖(index.html)에 있다.
 * index.html 에 적힌 스크립트를 그대로 돌린다 — 비슷하게 다시 적으면 진짜 줄의 오류를 못 잡는다(tasks/lessons.md 2026-12-24).
 */
const html = readFileSync('index.html', 'utf8');

interface Piece { style: { display: string }; textContent: string; heard: Map<string, (event: unknown) => void> }

function open() {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, 'index.html 의 스크립트를 찾지 못했습니다');
  const hears = (heard: Piece['heard']) => (type: string, hear: (event: unknown) => void) => { heard.set(type, hear); };
  const pieces = new Map([...html.matchAll(/<\w+ id="([^"]+)"([^>]*)>/g)].map(([, id, rest]) => {
    const heard: Piece['heard'] = new Map();
    return [id, { style: { display: /display:\s*none/.test(rest) ? 'none' : '' }, textContent: '', heard, addEventListener: hears(heard) }] as const;
  }));
  const heard: Piece['heard'] = new Map();
  const window = { onerror: null as null | ((message: string, from: string, line: number) => void), addEventListener: hears(heard) };
  vm.runInNewContext(script, { window, document: { getElementById: (id: string) => pieces.get(id) ?? null } });
  const piece = (id: string): Piece => { const one = pieces.get(id); assert.ok(one, `index.html 에 ${id} 가 없습니다`); return one; };
  return {
    fail: (message: string, line = 1) => window.onerror!(message, 'file:///app.js', line),
    reject: (reason: unknown) => heard.get('unhandledrejection')!({ reason }),
    close: () => piece('error-close').heard.get('click')!({}),
    shown: () => (piece('error-display').style.display === 'none' ? null : piece('error-text').textContent),
  };
}

test('오류가 나면 뜨고, 닫기를 누르면 사라진다', () => {
  const app = open();
  assert.equal(app.shown(), null);
  app.fail('Uncaught TypeError: 없음', 238);
  assert.equal(app.shown(), '[오류] Uncaught TypeError: 없음\nfile:///app.js:238');
  app.close();
  assert.equal(app.shown(), null);
});

test('닫은 글은 같은 오류가 되풀이돼도 다시 뜨지 않는다. 다른 오류는 뜬다', () => {
  const app = open();
  app.fail('가');
  app.close();
  for (let i = 0; i < 60; i++) app.fail('가');
  assert.equal(app.shown(), null);
  app.fail('나');
  assert.equal(app.shown(), '[오류] 나\nfile:///app.js:1');
  app.close();
  app.fail('가'); app.fail('나');
  assert.equal(app.shown(), null);
});

test('기다리던 일이 실패한 오류도 똑같이 뜨고 닫힌다', () => {
  const app = open();
  app.reject(new Error('끊김'));
  assert.equal(app.shown(), '[Promise 오류] 끊김');
  app.close();
  app.reject(new Error('끊김'));
  assert.equal(app.shown(), null);
  app.reject('까닭만');
  assert.equal(app.shown(), '[Promise 오류] 까닭만');
});

test('닫기는 이름이 있는 단추이고 글과 따로 있다 — 글을 바꿔도 단추가 지워지지 않는다', () => {
  assert.match(html, /<button id="error-close"[^>]* type="button"[^>]* aria-label="닫기"/);
  const box = html.slice(html.indexOf('<div id="error-display"'), html.indexOf('</button>', html.indexOf('id="error-close"')));
  assert.match(box, /<div id="error-text"[^>]*><\/div>\s*<button id="error-close"/);
});
