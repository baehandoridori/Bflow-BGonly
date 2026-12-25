/**
 * 고쳐 그릴 때 PD 와 그림 모델에 하는 말 (설계 7.1). 지금 그림이 첫 그림이고, 적은 말만 바꾼 같은 그림을 다시 그리게 한다.
 * PD 는 표시한 그림과 번호마다 적은 한국어를 읽고 영어 한 줄씩으로 옮긴다. PD 를 못 부르면 적은 말을 자리와 함께 그대로 보낸다.
 * 글은 진짜 모델로 시험해 다듬은 것이라 시험(baeGyeongEditRequests)이 글자까지 지킨다.
 */
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { BAE_KEEP_SAY, BAE_MARK, type BaeEditMark } from './marks.ts';

export interface BaeEditNote {
  /** 지금 그림 (작은 JPEG 데이터 주소). 그려서 알려 준 것은 얹지 않는다 */
  clean: string;
  /** 거기에 빨간 번호와 동그라미, 그려서 알려 준 것까지 얹은 것. 표시가 없으면 null */
  marked: string | null;
  /** ink: 그 자리에 사람이 대충 칠해 둔 것이 있다 (빨간 것만 그렸으면 없다: 그림 모델은 못 보는 것을 그리라는 말을 듣지 않는다) */
  lines: { n: number; say: string; keep?: true; ink?: true }[];
  /** 그림 전체에 할 말 (바꾼 재료까지) */
  whole: string;
}
/** lines · keep 은 그림 모델에 가는 영어, heard 는 사람이 읽는 한국어 한 줄 */
export interface BaeEditMemo { lines: string[]; keep: string; heard: string }

export const EDIT_MEMO_SCHEMA = {
  type: 'object', properties: { lines_en: { type: 'array', items: { type: 'string' } }, keep_en: { type: 'string' }, heard_ko: { type: 'string' } },
  required: ['lines_en', 'keep_en', 'heard_ko'], additionalProperties: false,
};
export const EDIT_MEMO_INS = [
  'You turn an artist\'s notes into edit instructions for an image model. "Picture" is a finished background for an animated show. "Picture with red marks" is the same picture with numbered red circles and loops drawn by the artist. The notes are in Korean, one per number, and may include a note for the whole picture.',
  'For each number write one short English instruction: first what is there now, in plain visual words and by what is around it, then what to change. Write one more for the whole picture if there is a note for it. Never mention numbers, marks, circles or red lines. Do not add changes the artist did not ask for.',
  'Notes marked KEEP are not changes: put them in keep_en as one sentence naming what must stay exactly as it is, or an empty string if there are none.',
  'Notes marked PAINTED point at rough strokes the artist painted on the picture: say what finished thing the strokes stand for, where it is and how big.',
  'heard_ko: one short, polite Korean sentence that tells the artist what you understood.',
].join('\n');

/** PD 에게 (POST /responses 의 몸). */
export function editMemoBody(model: string, note: BaeEditNote): Record<string, unknown> {
  const lines = note.lines.map((l) => {
    const say = l.say.trim(); const own = l.keep ? (say === BAE_KEEP_SAY ? '' : say) : say;
    const head = l.keep ? 'KEEP' : l.ink ? 'PAINTED' : ''; return `${l.n}. ${head && own ? `${head}: ${own}` : head || own}`;
  });
  if (note.whole.trim()) lines.push('Whole picture: ' + note.whole.trim());
  const content: Record<string, unknown>[] = [{ type: 'input_text', text: 'Notes:\n' + lines.join('\n') }, { type: 'input_text', text: 'Picture:' }, { type: 'input_image', image_url: note.clean, detail: 'high' }];
  if (note.marked) content.push({ type: 'input_text', text: 'Picture with red marks:' }, { type: 'input_image', image_url: note.marked, detail: 'high' });
  return { model, instructions: EDIT_MEMO_INS, input: [{ role: 'user', content }], text: { format: { type: 'json_schema', name: 'bae_edit_notes', strict: true, schema: EDIT_MEMO_SCHEMA } }, store: false };
}

/** PD 의 답 (글). 고칠 말이 비었으면 던진다: 그러면 적은 말을 그대로 보낸다. */
export function readEditMemo(outputText: string): BaeEditMemo {
  const o = JSON.parse(outputText) as { lines_en?: unknown; keep_en?: unknown; heard_ko?: unknown };
  const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const lines = (Array.isArray(o.lines_en) ? o.lines_en : []).map(text).filter(Boolean);
  if (!lines.length) throw new Error('PD가 고칠 말을 비워서 돌려줬어요.');
  return { lines, keep: text(o.keep_en), heard: text(o.heard_ko) };
}

const pct = (v: number) => Math.round(v * 100) + '%';
/** 표시의 자리를 글로: 가운데와 너비 */
function whereOf(m: BaeEditMark): string {
  if (!m.pts?.length) return `(x ${pct(m.x)}, y ${pct(m.y)}), about ${pct((m.r ?? BAE_MARK.R) * 2)} wide`;
  const xs = m.pts.map((p) => p[0]); const ys = m.pts.map((p) => p[1]); const x0 = Math.min(...xs); const x1 = Math.max(...xs);
  return `(x ${pct((x0 + x1) / 2)}, y ${pct((Math.min(...ys) + Math.max(...ys)) / 2)}), about ${pct(x1 - x0)} wide`;
}
/** PD 를 못 부를 때: 적은 말을 자리와 함께 그대로. */
export function editRaw(note: BaeEditNote, marks: readonly BaeEditMark[]): BaeEditMemo {
  const at = (n: number) => { const m = marks.find((x) => x.n === n); return m ? whereOf(m) : null; };
  const lines = note.lines.filter((l) => !l.keep).map((l) => { const w = at(l.n); return (w ? `At ${w}: ` : '') + l.say.trim(); });
  if (note.whole.trim()) lines.push('The whole picture: ' + note.whole.trim());
  return { lines, keep: note.lines.filter((l) => l.keep).map((l) => at(l.n)).filter(Boolean).map((w) => 'the area at ' + w).join('; '), heard: '' };
}
/** PD 의 줄이 부탁보다 적으면 합쳤는지 빠뜨렸는지 알 수 없다: 적은 말도 자리와 함께 덧붙여, 값을 치른 부탁이 조용히 빠지지 않게 한다. */
export function fullMemo(m: BaeEditMemo, note: BaeEditNote, marks: readonly BaeEditMark[]): BaeEditMemo {
  const said = editRaw(note, marks).lines; return m.lines.length < said.length ? { ...m, lines: [...m.lines, ...said] } : m;
}

/** 그림 모델에 가는 글. refs = 함께 보내는 참고 그림 수, ink = 지금 그림 위에 칠한 것이 있나. */
export function editPrompt(m: BaeEditMemo, o: { refs: number; ink: boolean }): string {
  return [
    'Image 1 is a finished background picture. Draw the same picture again with only these changes:',
    ...m.lines.map((l) => '- ' + l),
    ...(m.keep ? ['Keep exactly as it is: ' + m.keep] : []),
    'Everything else stays the same as Image 1: camera, framing, composition, shapes, line work, flat colors, light and shadow, level of detail.',
    ...(o.refs ? ['The other images are references for the changes only. Do not copy their framing.'] : []),
    ...(o.ink ? ['The rough strokes painted over Image 1 are a sketch of a change. Draw the finished thing there in the same style and leave no strokes.'] : []),
    'Do not add any words, numbers, arrows or red marks that the changes do not ask for.',
  ].join('\n');
}
