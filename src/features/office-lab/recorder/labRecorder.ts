/**
 * 실험실 — 지난 30초 다시보기(게임기의 '방금 장면 저장'처럼).
 *
 * 무대가 한 장을 그린 직후 capture 를 부른다(같은 작업 안이라 캔버스 그림을 읽을 수 있다). 1초에 열다섯 장만 골라, 가로 960점
 * 이하로 줄여 작은 그림 파일(webp, 안 되면 jpeg)로 눌러 담는다. 가장 새 30초만 남기고, 모은 크기가 30MB 를 넘으면 오래된 것부터 버린다.
 * 모든 것은 이 PC 의 메모리에만 있다 — 서버로도 파일로도 나가지 않는다(저장 단추를 누를 때만 내려받기로 나간다).
 */

export interface LabReplayFrame {
  /** 그린 때(performance.now 기준, 밀리초). */
  t: number;
  blob: Blob;
  w: number;
  h: number;
}

const KEEP_MS = 30_000;
const FPS = 15;
const MAX_BYTES = 30 * 1024 * 1024;
const MAX_WIDTH = 960;
/** 눌러 담는 중인 장이 이만큼 밀려 있으면 이번 장은 건너뛴다(느린 PC 에서 메모리가 쌓이지 않게). */
const MAX_PENDING = 3;

export class LabRecorder {
  /** 다시보기 창이 열려 있는 동안은 모으지 않는다(보고 있는 장면이 밀려나지 않게). */
  paused = false;
  private frames: LabReplayFrame[] = [];
  private bytes = 0;
  private last = -Infinity;
  private pending = 0;
  private disposed = false;
  private type: 'image/webp' | 'image/jpeg' = 'image/webp';
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { alpha: false });

  constructor() {
    if (import.meta.env.DEV) (window as unknown as { __labRecorder?: LabRecorder }).__labRecorder = this;
  }

  /** 모아 둔 길이(초). */
  get seconds(): number {
    const n = this.frames.length;
    return n < 2 ? 0 : (this.frames[n - 1].t - this.frames[0].t) / 1000;
  }

  /** 모아 둔 크기(바이트). */
  get size(): number { return this.bytes; }

  /** 지금 모아 둔 장들(창이 열린 동안 고정해서 쓰도록 사본을 준다). */
  snapshot(): LabReplayFrame[] {
    return [...this.frames];
  }

  capture(source: HTMLCanvasElement, now: number): void {
    if (this.paused || this.disposed || !this.ctx) return;
    if (now - this.last < 1000 / FPS - 4) return;
    if (this.pending >= MAX_PENDING) return;
    if (!source.width || !source.height) return;
    this.last = now;
    const w = Math.min(MAX_WIDTH, source.width), h = Math.max(1, Math.round(source.height * w / source.width));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(source, 0, 0, w, h);
    this.pending += 1;
    // toBlob 은 부른 때의 그림을 떠 간다 — 다음 장을 같은 캔버스에 그려도 섞이지 않는다.
    this.canvas.toBlob((blob) => {
      this.pending -= 1;
      if (!blob || this.disposed) return;
      // 이 PC 의 엔진이 webp 를 못 만들면 다음부터 jpeg 로.
      if (this.type === 'image/webp' && blob.type !== 'image/webp') this.type = 'image/jpeg';
      this.push({ t: now, blob, w, h });
    }, this.type, 0.8);
  }

  private push(frame: LabReplayFrame): void {
    // 늦게 끝난 압축이 순서를 뒤집지 않게 제자리에 끼운다.
    let i = this.frames.length;
    while (i > 0 && this.frames[i - 1].t > frame.t) i -= 1;
    this.frames.splice(i, 0, frame);
    this.bytes += frame.blob.size;
    const newest = this.frames[this.frames.length - 1].t;
    while (this.frames.length > 1 && (newest - this.frames[0].t > KEEP_MS || this.bytes > MAX_BYTES)) {
      const old = this.frames.shift();
      if (old) this.bytes -= old.blob.size;
    }
  }

  /** 지금 모아 둔 것의 한 구간(첫 장 기준 밀리초)을 영상으로 만든다. 없으면 null. */
  exportWebm(startMs = 0, endMs = Infinity, onProgress?: (done: number) => void, signal?: { cancelled: boolean }): Promise<Blob | null> {
    return labReplayToWebm(this.snapshot(), startMs, endMs, onProgress, signal);
  }

  clear(): void {
    this.frames = [];
    this.bytes = 0;
    this.last = -Infinity;
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
    this.canvas.width = 0; this.canvas.height = 0;
    const holder = window as unknown as { __labRecorder?: LabRecorder };
    if (holder.__labRecorder === this) delete holder.__labRecorder;
  }
}

// ─── 영상으로 만들기 ────────────────────────────────────────────────────────────────────────────

const VIDEO_TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

/** 이 엔진이 만들 수 있는 영상 형식. 없으면 null. */
export function labReplayVideoType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return VIDEO_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * 고른 구간(startMs~endMs, 첫 장 기준)의 장들을 제 박자로 다시 그리며 영상(webm)으로 굳힌다. 영상 기록기가 실제 시간으로만
 * 받으므로 구간 길이만큼 걸린다. onProgress 는 0~1. signal 로 멈출 수 있다(멈추면 null).
 */
export async function labReplayToWebm(
  frames: readonly LabReplayFrame[], startMs: number, endMs: number,
  onProgress?: (done: number) => void, signal?: { cancelled: boolean },
): Promise<Blob | null> {
  const type = labReplayVideoType();
  if (!type || !frames.length) return null;
  const t0 = frames[0].t;
  const picked = frames.filter((frame) => frame.t - t0 >= startMs - 1 && frame.t - t0 <= endMs + 1);
  if (!picked.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = picked[0].w; canvas.height = picked[0].h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;
  // 첫 장을 먼저 그려 두어야 영상의 첫머리가 검지 않다.
  const first = await createImageBitmap(picked[0].blob);
  ctx.drawImage(first, 0, 0, canvas.width, canvas.height);
  first.close();
  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
  recorder.start(250);
  const began = performance.now(), span = Math.max(1, picked[picked.length - 1].t - picked[0].t);
  // 다음 장을 미리 풀어 둔다 — 그릴 때가 되면 바로 그린다.
  let next = picked.length > 1 ? createImageBitmap(picked[1].blob) : null;
  for (let i = 1; i < picked.length; i++) {
    if (signal?.cancelled) break;
    const bitmap = await next!;
    next = i + 1 < picked.length ? createImageBitmap(picked[i + 1].blob) : null;
    await sleep(began + (picked[i].t - picked[0].t) - performance.now());
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    onProgress?.((picked[i].t - picked[0].t) / span);
  }
  if (next) (await next).close();
  await sleep(1000 / FPS);
  recorder.stop();
  await stopped;
  for (const track of stream.getTracks()) track.stop();
  onProgress?.(1);
  if (signal?.cancelled) return null;
  return new Blob(chunks, { type: type.split(';')[0] });
}

/** 내려받기 파일 이름: Bflow-실험실-YYYYMMDD-HHMMSS.확장자 (이 PC 의 시각). */
export function labReplayFileName(ext: string, now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  return `Bflow-실험실-${stamp}.${ext}`;
}

/** 만든 파일을 내려받기로 내보낸다(서버로 보내지 않는다). */
export function labDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
