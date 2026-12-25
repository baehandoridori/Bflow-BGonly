/** BAE경 화면의 말 (설계 5.4): 같은 것은 한 이름으로. 옛말은 주석 · '예전 이름' 칸 · 예전 글을 바꿔 주는 screenWords 에만 있다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { TOOL_TEXT } from '../src/features/bae-gyeong/make/board/boardText.ts';
import { screenWords } from '../src/features/bae-gyeong/state/screenWords.ts';
import { doneRecord, startApp } from './helpers/baeMakeRig.ts';

const OLD = ['페인트통', '스포이드', '선 사이 틈', '메모 펜', '레퍼런스', '지문', 'AI 이미지', '끼워져', '끼우기', '끼운 그림'];
/** 화면 폴더의 글자(문자열 · 템플릿 조각 · JSX 글)만. 주석과 was: 칸은 보지 않는다. */
function texts(dir: string): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const file = path.join(e.parentPath, e.name).split('\\').join('/'); if (!e.isFile() || !/\.tsx?$/.test(e.name) || file.endsWith('state/screenWords.ts')) continue;
    const src = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const go = (n: ts.Node): void => {
      if (ts.isPropertyAssignment(n) && n.name.getText(src) === 'was') return;
      if (ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) out.push({ file, text: n.text.trim() });
      ts.forEachChild(n, go);
    };
    go(src);
  }
  return out;
}

test('옛말이 화면 글에 남지 않았다', () => {
  const all = texts('src/features/bae-gyeong'); assert.ok(all.length > 2000, '글을 읽었다');
  assert.deepEqual(all.filter(({ text }) => OLD.some((w) => text.includes(w))).map((t) => `${t.file}: ${t.text}`), []);
});
test('도구의 새 이름과 예전 이름', () => {
  const n = (k: keyof typeof TOOL_TEXT) => [TOOL_TEXT[k].name, TOOL_TEXT[k].was];
  assert.deepEqual([n('fill'), n('picker'), n('mark'), n('arrow'), n('text'), n('select'), n('guide'), n('pen')],
    [['면 채우기', '페인트통'], ['색 집기', '스포이드'], ['빨간 펜', '메모 펜'], ['빨간 화살표', '화살표'], ['빨간 글씨', '글씨'], ['메모 고르기', '메모'], ['투시선 옮기기', '가이드'], ['펜', null]]);
});
test('공용 글은 그대로 두고 화면에 낼 때만 새 말로', () => {
  assert.equal(screenWords('이 장소의 그림체 기준이라 레퍼런스 이미지 예시는 보내지 않아요.'), '이 장소의 그림체 기준이라 그림체 예시는 보내지 않아요.');
  assert.equal(screenWords('레퍼런스는 두고 레퍼런스를 더해 레퍼런스와 레퍼런스로'), '참고 그림은 두고 참고 그림을 더해 참고 그림과 참고 그림으로');
  assert.deepEqual(['개발자 지문이', '개발자 지문으로', '페인트통으로'].map(screenWords), ['꼭 지킬 말이', '꼭 지킬 말로', '면 채우기로']);
  assert.equal(screenWords('창문을 두 개 넣었어요.'), '창문을 두 개 넣었어요.');
});
test('예전 기록의 알림과 공용 안내도 화면에서는 새 말', async () => {
  const app = await startApp(); const old = '주문서에 레퍼런스 이미지 예시 문장이 있었는데 고른 예시가 없어서, 그 문장은 뺐어요.';
  const rec = doneRecord(); rec.pd = { ...rec.pd, notesKo: [old] };
  assert.deepEqual(app.recordOrderPane(rec).notes, ['주문서에 그림체 예시 문장이 있었는데 고른 예시가 없어서, 그 문장은 뺐어요.']); assert.deepEqual(rec.pd.notesKo, [old], '기록은 그대로');
  app.useBaeMake.setState({ bases: [{ id: 1, src: '', w: 16, h: 9, note: '', parts: [], sw: {} }] }); assert.match(app.stylePlaceHint(), /그림체 예시는 보내지 않아요/);
});
