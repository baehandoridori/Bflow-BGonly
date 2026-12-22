import type { TerraceLevel } from './terraceQualitySetting.ts';

// 도트 격자와 카메라는 모든 단계에서 같다. 게임 진행과 입력은 원래 시간으로 처리하고 그리기만 조절한다.
export const terraceRates = {
  high:     { sky: 20, action: Infinity, blurred: 10 },
  balanced: { sky: 12, action: 30,       blurred: 6 },
  eco:      { sky: 8,  action: 20,       blurred: 4 },
} as const;

function nextFrame(now: number, due: number, gap: number) {
  // 60/120/144Hz에서도 오차를 누적하지 않는다. 긴 중단 뒤 밀린 장들을 몰아 그리지 않는다.
  return (now - due > gap * .5 ? now : due) + gap;
}

export class TerracePacer {
  private sky = -Infinity;
  private action = -Infinity;
  reset() { this.sky = this.action = -Infinity; }

  due(now: number, level: TerraceLevel, sky: boolean, action: boolean, reduced: boolean, blurred: boolean) {
    const rates = terraceRates[level];
    const next = now + 1; // 브라우저 타임스탬프 반올림
    if (action ? next < this.action : (!sky || next < this.sky)) return false;
    const skyGap = Math.max(reduced ? 120 : 0, 1000 / (blurred ? rates.blurred : rates.sky));
    const actionGap = 1000 / (blurred ? rates.blurred : rates.action);
    this.sky = action ? now + skyGap : nextFrame(now, this.sky, skyGap);
    this.action = action ? nextFrame(now, this.action, actionGap) : now;
    return true;
  }
}

// 2초 단위로 그리기 비용과 실제 프레임 간격을 따로 관찰한다. 의도적으로 건너뛴 장은 느린 장으로 세지 않는다.
class Cost {
  private count = 0;
  private total = 0;
  add(ms: number) {
    this.total += Math.min(ms, 50);
    this.count++;
  }
  mean(min: number) { return this.count >= min ? this.total / this.count : 0; }
  clear() { this.total = this.count = 0; }
}

export class TerraceLoad {
  private cpu = new Cost();
  private gpu = new Cost();
  private frames = new Cost();
  private start = -1;
  private previous = -1;
  private streak = 0;
  private clear() { this.cpu.clear(); this.gpu.clear(); this.frames.clear(); }
  reset() {
    this.clear();
    this.start = this.previous = -1;
    this.streak = 0;
  }
  draw(cpuMs: number, gpuMs?: number) {
    this.cpu.add(cpuMs);
    if (gpuMs !== undefined) this.gpu.add(gpuMs);
  }
  tick(now: number, frameMs: number, level: TerraceLevel): TerraceLevel {
    if (this.start < 0 || now - this.previous > 500 || now < this.previous) {
      this.reset();
      this.start = now;
    }
    this.previous = now;
    this.frames.add(frameMs);
    if (now - this.start < 2000) return level;
    const cost = Math.max(this.cpu.mean(4), this.gpu.mean(2));
    const interval = this.frames.mean(8);
    this.clear();
    this.start = now;
    // 60Hz의 한 장(16.7ms) 전부를 배경에 쓰지 않는다. 회복은 하향보다 느리고 기준도 더 엄격하다.
    const over = level === 'high' ? cost > 11 || interval > 26 : cost > 18 || interval > 42;
    const spare = level === 'eco' ? cost < 13 && interval < 32 : cost < 8 && interval < 21;
    if (cost && over && level !== 'eco') this.streak = Math.max(0, this.streak) + 1;
    else if (cost && spare && level !== 'high') this.streak = Math.min(0, this.streak) - 1;
    else this.streak = 0;
    if (this.streak >= 2 || this.streak <= -4) {
      const down = this.streak > 0;
      this.streak = 0;
      return down ? (level === 'high' ? 'balanced' : 'eco') : (level === 'eco' ? 'balanced' : 'high');
    }
    return level;
  }
}

// WebGL2 타이머가 없는 환경은 CPU와 화면 간격만 사용한다. 결과를 기다리며 렌더링을 멈추지 않는다.
export class TerraceGpuTimer {
  private pending: WebGLQuery | null = null;
  private running = false;
  private next = 0;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;

  private readonly gl: WebGL2RenderingContext;
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  begin(now: number): number | undefined {
    const { gl, ext } = this;
    if (!ext || this.running) return;
    if (this.pending) {
      if (!gl.getQueryParameter(this.pending, gl.QUERY_RESULT_AVAILABLE)) return;
      const query = this.pending;
      this.pending = null;
      const valid = !gl.getParameter(ext.GPU_DISJOINT_EXT);
      const ns = valid ? gl.getQueryParameter(query, gl.QUERY_RESULT) : 0;
      gl.deleteQuery(query);
      if (ns > 0) return ns / 1e6;
    }
    if (now < this.next) return;
    this.next = now + 350;
    if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) || gl.getParameter(ext.GPU_DISJOINT_EXT)) return;
    this.pending = gl.createQuery();
    if (this.pending) {
      gl.beginQuery(ext.TIME_ELAPSED_EXT, this.pending);
      this.running = true;
    }
  }

  end() {
    if (this.running && this.ext) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.running = false;
  }

  reset() {
    this.end();
    if (this.pending) this.gl.deleteQuery(this.pending);
    this.pending = null;
    this.next = 0;
  }
}
