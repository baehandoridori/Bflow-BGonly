/**
 * 그림 파일(고르기 · 끌어 놓기 · 붙여넣기)을 소품 한 장으로 연다 — 이 PC 의 화면 안에서만. 원본은 어디에도 저장하거나 보내지 않는다.
 * 여기서는 파일을 점 자료로 여는 것까지만 하고, 맞추기와 색 줄이기는 domain/officeDeskPicture.ts 가 한다.
 */
import { officeDeskPicture } from './domain/officeDeskPicture';
import type { OfficePixels } from './domain/officePixels';

export const OFFICE_DESK_PICTURE_TYPES = 'image/png,image/jpeg,image/webp,image/gif';
const MAX_BYTES = 20 * 1024 * 1024;
/** 이보다 긴 변은 여는 김에 줄인다(어차피 128점이 된다 — 큰 사진의 점을 전부 쥐지 않으려고). */
const MAX_SIDE = 2048;

/** 소품 한 장을, 넣을 수 없으면 그 까닭 한 줄을 준다. 움직이는 그림은 첫 장이다. */
export async function readOfficeDeskPicture(file: File): Promise<OfficePixels | string> {
  if (!OFFICE_DESK_PICTURE_TYPES.split(',').includes(file.type)) return 'png · jpg · webp · gif 그림만 넣을 수 있어요.';
  if (file.size > MAX_BYTES) return '20MB가 넘는 그림은 넣을 수 없어요. 더 작은 그림을 넣어 주세요.';
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    // 점을 읽기만 할 캔버스다: 그래픽 카드를 거치지 않아 PC 가 달라도 같은 점이 나온다.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return officeDeskPicture({ w: width, h: height, data }) ?? '보이는 것이 없는 그림이에요. 전부 투명해요.';
  } catch {
    return '읽을 수 없는 그림 파일이에요. 다른 그림을 넣어 주세요.';
  } finally {
    bitmap?.close();
  }
}
