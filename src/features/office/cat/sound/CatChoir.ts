/**
 * 고양이의 소리를 때맞춰 낸다. 무대의 고양이(render/OfficeCat.ts)가 장마다 '지금 나야 할 소리들'을 건네면, 아직 내지 않은 것만 제때 한 번씩 낸다.
 *
 * 아무것도 알리지 않는다: 모든 PC 가 같은 시간표와 같은 소식을 보고 저마다 낸다. 사무실을 보고 있지 않거나 껐으면 조용하고, 그동안 지나간 소리는
 * 돌아왔을 때 몰아서 내지 않는다. 낼 것이 없으면 스피커를 재운다(사무실을 켜 두기만 한 PC 의 소리 장치를 잡고 있지 않는다).
 */
import type { CatPoint } from '../catLand.ts';
import { CAT_PICKED } from './catCries.ts';
import type { CatCue, CatHeard } from './catCries.ts';
import { CatSound } from './CatSound.ts';

/** 이만큼(ms) 넘게 늦은 소리는 넘긴다 · 곧(ms) 낼 소리가 있으면 스피커를 미리 깨운다 · 낸 것을 잊는 때(ms). */
const LATE = 600, SOON = 1_500, FORGET = 8_000;
/** 이보다 작게 들릴 소리는 내지 않는다. */
const FAINT = 0.015;
/** 소리마다 조금씩 다르게: 높이의 흔들림. */
const SWAY = 0.03;

export class CatChoir {
  private readonly speaker: Pick<CatSound, 'setLevel' | 'wake' | 'rest' | 'sleep' | 'play' | 'purr' | 'dispose'>;
  private readonly random: () => number;
  private readonly done = new Map<string, number>();
  /** 다음 소리까지(ms). 없으면 Infinity. */
  next = Infinity;

  constructor(speaker: CatChoir['speaker'] = new CatSound(), random: () => number = Math.random) { this.speaker = speaker; this.random = random; }

  /** 이번 장. cues 는 알고 있는 소리 모두(벌써 낸 것도 있다), purr 는 골골의 크기(0 이면 없다), hear 는 거기서 나는 소리가 나에게 어떻게 들리나. */
  frame(now: number, on: boolean, cues: readonly CatCue[], purr: number, hear: (at: CatPoint) => CatHeard): void {
    const { speaker, done } = this;
    this.next = Infinity;
    speaker.setLevel(on ? CAT_PICKED.loud : 0);
    if (!on) { this.gurgle(0); speaker.rest(); return; }
    for (const [key, at] of done) if (Math.abs(now - at) > FORGET) done.delete(key);
    for (const cue of cues) {
      const late = now - cue.at;
      if (late > LATE || done.has(cue.key)) continue;
      if (late < 0) { this.next = Math.min(this.next, -late); if (-late < SOON) speaker.wake(); continue; }
      const { gain, pan } = hear(cue.from), much = gain * cue.gain;
      if (much > FAINT) {
        speaker.wake();
        // 막 깨어난 스피커는 조금 뒤에 소리를 낸다: 다음 장에 다시 해 본다.
        if (speaker.play(cue.voice, { gain: much, pan, rate: cue.rate * (1 + (this.random() * 2 - 1) * SWAY), throat: CAT_PICKED.throat }) === 0) { this.next = 0; continue; }
      }
      done.set(cue.key, cue.at);
    }
    if (purr > FAINT) speaker.wake();
    this.gurgle(purr);
    speaker.rest();
  }

  /** 바로 한 번 낸다(수첩에서 소리를 켰을 때의 대답). 스피커가 깨어나는 데 시간이 걸리면 1초 안에서 다시 해 본다. */
  say(cry: 'ask' | 'meow'): void {
    const { speaker } = this, voice = CAT_PICKED[cry];
    if (!voice) return;
    speaker.setLevel(CAT_PICKED.loud); speaker.wake();
    const go = (more: number): void => { if (!speaker.play(voice, { throat: CAT_PICKED.throat }) && more > 0) setTimeout(() => go(more - 1), 90); };
    go(10);
  }

  private gurgle(much: number): void { if (CAT_PICKED.purr) this.speaker.purr(CAT_PICKED.purr, much); }

  /** 사무실이 보이지 않게 됐다: 바로 조용해진다. */
  hush(): void { this.next = Infinity; this.speaker.sleep(); }
  dispose(): void { this.speaker.dispose(); }
}
