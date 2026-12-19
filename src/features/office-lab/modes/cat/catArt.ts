/**
 * 고양이 그림을 three 의 텍스처로 만든다. 옆모습은 오른쪽 · 왼쪽(뒤집은 것) 두 벌이다.
 * 텍스처는 DataTexture 라 실험실 조명이 그림의 굴곡(노멀)을 만들어 빛을 받는다.
 * 털색을 바꾸면(recolor) 같은 텍스처에 다시 칠한다 — 고양이가 낀 그림이 그대로 따라온다.
 */
import type { DataTexture } from 'three';
import { officePixelTexture, writeOfficePixelTexture } from '../../../office/render/officeTexture.ts';
import {
  CAT_COAT_DEFAULT, CAT_EMOTES, CAT_FACE_FRAMES, CAT_SIDE_FRAMES, CAT_SIZE, catEmotePixels, catFrameIndex, catPaint, catTreatPixels, mirrorPixels,
} from './catPixels.ts';
import type { CatCoat, CatEmote, CatFaceFrame, CatFrame, CatPixels, CatSideFrame } from './catPixels.ts';

const SIDE = new Set<string>(CAT_SIDE_FRAMES);

export class CatArt {
  private readonly right = new Map<CatSideFrame, DataTexture>();
  private readonly left = new Map<CatSideFrame, DataTexture>();
  private readonly faces = new Map<CatFaceFrame, DataTexture>();
  private readonly emoteMaps = new Map<CatEmote, DataTexture>();
  private readonly index = new Map<CatFrame, Uint8Array>();
  readonly treat: DataTexture;
  readonly treatSize: { w: number; h: number };

  constructor(coat: CatCoat = CAT_COAT_DEFAULT) {
    for (const name of [...CAT_SIDE_FRAMES, ...CAT_FACE_FRAMES]) this.index.set(name, catFrameIndex(name));
    for (const name of CAT_SIDE_FRAMES) {
      const px = this.paint(name, coat);
      this.right.set(name, officePixelTexture(px));
      this.left.set(name, officePixelTexture(mirrorPixels(px)));
    }
    for (const name of CAT_FACE_FRAMES) this.faces.set(name, officePixelTexture(this.paint(name, coat)));
    for (const name of CAT_EMOTES) this.emoteMaps.set(name, officePixelTexture(catEmotePixels(name)));
    const treat = catTreatPixels();
    this.treat = officePixelTexture(treat);
    this.treatSize = { w: treat.w, h: treat.h };
  }

  private paint(name: CatFrame, coat: CatCoat): CatPixels {
    return { w: CAT_SIZE, h: CAT_SIZE, data: catPaint(this.index.get(name)!, coat) };
  }

  /** 털색을 바꾼다(모든 장을 같은 텍스처에 다시 칠한다). */
  recolor(coat: CatCoat): void {
    for (const name of CAT_SIDE_FRAMES) {
      const px = this.paint(name, coat);
      writeOfficePixelTexture(this.right.get(name)!, px);
      writeOfficePixelTexture(this.left.get(name)!, mirrorPixels(px));
    }
    for (const name of CAT_FACE_FRAMES) writeOfficePixelTexture(this.faces.get(name)!, this.paint(name, coat));
  }

  /** 한 장. 옆모습이면 left 로 쪽을 고른다(앞 · 뒤 장은 쪽이 없다). */
  frame(name: CatFrame, left: boolean): DataTexture {
    if (SIDE.has(name)) return (left ? this.left : this.right).get(name as CatSideFrame)!;
    return this.faces.get(name as CatFaceFrame)!;
  }

  emote(name: CatEmote): DataTexture { return this.emoteMaps.get(name)!; }

  dispose(): void {
    for (const map of [this.right, this.left, this.faces, this.emoteMaps]) {
      for (const texture of map.values()) texture.dispose();
      map.clear();
    }
    this.treat.dispose();
  }
}
