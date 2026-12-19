/**
 * 실험실 — 낮은 해상도 그림판에 그린 세계를 화면에 옮긴다. 도트는 정수 배로 뚝뚝 끊어 키우고(가장 가까운 점), 밝은 곳은 부드럽게
 * 번진다(빛 번짐 — 반만 한 그림판에서 밝은 점만 골라 가로 · 세로로 흐린다). 가장자리를 조금 어둡게(비네트) 한다.
 */
import {
  DepthTexture, HalfFloatType, LinearFilter, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';
import type { Camera, WebGLRenderer } from 'three';

const VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const BRIGHT = [
  'uniform sampler2D map; uniform float threshold; varying vec2 vUv;',
  'void main() {',
  '  vec3 c = texture2D(map, vUv).rgb;',
  '  float l = max(max(c.r, c.g), c.b);',
  '  gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.35, l), 1.0);',
  '}',
].join('\n');

const BLUR = [
  'uniform sampler2D map; uniform vec2 step; varying vec2 vUv;',
  'void main() {',
  '  vec3 c = texture2D(map, vUv).rgb * 0.227;',
  '  c += texture2D(map, vUv + step * 1.385).rgb * 0.316; c += texture2D(map, vUv - step * 1.385).rgb * 0.316;',
  '  c += texture2D(map, vUv + step * 3.231).rgb * 0.070; c += texture2D(map, vUv - step * 3.231).rgb * 0.070;',
  '  gl_FragColor = vec4(c, 1.0);',
  '}',
].join('\n');

const FINAL = [
  'uniform sampler2D map; uniform sampler2D bloom; uniform float bloomGain; uniform float vignette; uniform vec3 lift; uniform float exposure;',
  'varying vec2 vUv;',
  'void main() {',
  '  vec3 c = texture2D(map, vUv).rgb * exposure;',
  '  c += texture2D(bloom, vUv).rgb * bloomGain;',
  '  c = c + lift * (1.0 - c);',
  '  vec2 d = vUv - 0.5; float v = 1.0 - dot(d, d) * vignette;',
  '  gl_FragColor = vec4(clamp(c * v, 0.0, 1.0), 1.0);',
  '}',
].join('\n');

export interface LabPostLook {
  bloom: number;
  threshold: number;
  vignette: number;
  /** 어두운 곳을 이 색 쪽으로 조금 들어 올린다(밤의 푸른 기). 0 이면 그대로. */
  lift: [number, number, number];
  exposure: number;
}

export const LAB_POST_DEFAULT: LabPostLook = { bloom: 0.9, threshold: 0.62, vignette: 0.9, lift: [0.0, 0.0, 0.0], exposure: 1 };

export class LabPost {
  readonly low: WebGLRenderTarget;
  private readonly brightTarget: WebGLRenderTarget;
  private readonly blurTarget: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh;
  private readonly bright: ShaderMaterial;
  private readonly blur: ShaderMaterial;
  private readonly final: ShaderMaterial;
  look: LabPostLook = { ...LAB_POST_DEFAULT, lift: [...LAB_POST_DEFAULT.lift] };

  constructor() {
    this.low = new WebGLRenderTarget(4, 4, {
      minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true, stencilBuffer: false, generateMipmaps: false, depthTexture: new DepthTexture(4, 4),
    });
    const half = { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false, type: HalfFloatType, format: RGBAFormat };
    this.brightTarget = new WebGLRenderTarget(2, 2, half);
    this.blurTarget = new WebGLRenderTarget(2, 2, half);
    this.bright = new ShaderMaterial({ uniforms: { map: { value: this.low.texture }, threshold: { value: 0.6 } }, vertexShader: VERTEX, fragmentShader: BRIGHT, depthTest: false, depthWrite: false });
    this.blur = new ShaderMaterial({ uniforms: { map: { value: null }, step: { value: new Vector2() } }, vertexShader: VERTEX, fragmentShader: BLUR, depthTest: false, depthWrite: false });
    this.final = new ShaderMaterial({
      uniforms: {
        map: { value: this.low.texture }, bloom: { value: this.brightTarget.texture }, bloomGain: { value: 0.9 }, vignette: { value: 0.9 },
        lift: { value: [0, 0, 0] }, exposure: { value: 1 },
      },
      vertexShader: VERTEX, fragmentShader: FINAL, depthTest: false, depthWrite: false,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(lowW: number, lowH: number): void {
    if (this.low.width === lowW && this.low.height === lowH) return;
    this.low.setSize(lowW, lowH);
    const hw = Math.max(1, Math.ceil(lowW / 2)), hh = Math.max(1, Math.ceil(lowH / 2));
    this.brightTarget.setSize(hw, hh);
    this.blurTarget.setSize(hw, hh);
  }

  /** 세계를 그림판에 그린다(지우는 색은 렌더러의 것). */
  renderWorld(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    renderer.setRenderTarget(this.low);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
  }

  /** 그림판을 화면에 옮긴다. view 는 기기 픽셀(왼쪽 아래 기준)의 자리와 크기. */
  present(renderer: WebGLRenderer, view: { x: number; y: number; w: number; h: number }): void {
    const look = this.look;
    if (look.bloom > 0.001) {
      this.quad.material = this.bright;
      this.bright.uniforms.threshold.value = look.threshold;
      renderer.setRenderTarget(this.brightTarget);
      renderer.render(this.scene, this.camera);
      for (let pass = 0; pass < 2; pass++) {
        this.quad.material = this.blur;
        this.blur.uniforms.map.value = this.brightTarget.texture;
        (this.blur.uniforms.step.value as Vector2).set((pass + 1) / this.brightTarget.width, 0);
        renderer.setRenderTarget(this.blurTarget);
        renderer.render(this.scene, this.camera);
        this.blur.uniforms.map.value = this.blurTarget.texture;
        (this.blur.uniforms.step.value as Vector2).set(0, (pass + 1) / this.brightTarget.height);
        renderer.setRenderTarget(this.brightTarget);
        renderer.render(this.scene, this.camera);
      }
    }
    this.quad.material = this.final;
    const u = this.final.uniforms;
    u.bloomGain.value = look.bloom; u.vignette.value = look.vignette; u.lift.value = look.lift; u.exposure.value = look.exposure;
    renderer.setRenderTarget(null);
    renderer.setViewport(view.x, view.y, view.w, view.h);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.low.depthTexture?.dispose();
    this.low.dispose(); this.brightTarget.dispose(); this.blurTarget.dispose();
    this.bright.dispose(); this.blur.dispose(); this.final.dispose();
    this.quad.geometry.dispose();
  }
}
