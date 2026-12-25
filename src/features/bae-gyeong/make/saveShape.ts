/** 다른 모양으로 저장하기 (설계 5.8): 이 PC 의 원본을 읽고 → 그려서 → 저장 창. 그림은 화면이 만들고, 창과 쓰기는 메인이 한다. */
import { exportName, type BaeSaveKind, type BaeSavesView, type BaeTurn } from './exportPictures.ts';

export interface ShapeDeps {
  file(jobId: string, name: 'result.png' | 'rough.jpg'): Promise<Uint8Array | null>;
  get(url: string): Promise<Blob>;
  fhd(pic: Blob): Promise<Blob>; side(rough: Blob, pic: Blob): Promise<Blob>;
  /** 수평으로 돌려 보낸 러프를 그린 자리로 */
  back(rough: Blob, t: BaeTurn): Promise<Blob>;
  save(name: string, png: Uint8Array): Promise<string | null>;
}
/** src = 서버에 있는 미리보기 */
export interface ShapeOf { id: string; title: string; src: string | null; saves: BaeSavesView }
const blob = (b: Uint8Array) => new Blob([b as BlobPart]);
/** where = 저장한 자리 (그만두면 null), preview = 원본이 없어 미리보기로 만들었다. 나란히 놓은 것은 보기용이라 그래도 된다 */
export async function shapeOf(d: ShapeDeps, kind: BaeSaveKind, t: ShapeOf): Promise<{ where: string | null; preview: boolean }> {
  const own = await d.file(t.id, 'result.png'); const { fhd, side } = t.saves;
  if (!own && (kind === 'fhd' || !t.src)) throw new Error('이 PC에 원본이 없어요. 만든 PC에서 저장해 주세요.');
  if (kind === 'fhd' ? !fhd : !side) throw new Error('이 그림은 그렇게 저장할 수 없어요.');
  const done = async (name: string, png: Blob, preview: boolean) => ({ where: await d.save(name, new Uint8Array(await png.arrayBuffer())), preview });
  if (kind === 'fhd') return done(exportName(t.title, fhd!), await d.fhd(blob(own!)), false);
  const { jobId, src, turn } = side!; const file = jobId ? await d.file(jobId, 'rough.jpg') : null; const [rough, pic] = await Promise.all([file ? blob(file) : d.get(src), own ? blob(own) : d.get(t.src!)]);
  return done(exportName(t.title, 'side'), await d.side(turn ? await d.back(rough, turn) : rough, pic), !own);
}
