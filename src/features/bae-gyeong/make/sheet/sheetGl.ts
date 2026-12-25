/**
 * 작화지 한 장면을 그리는 WebGL2 (설계 5.2, 시안 sheet-gl.js 의 종이 방식). 위쪽 핀에 물린 종이가 쌓이고, 맨 위 장이 휘며 들린다.
 * 그려 달라고 할 때 한 번 그릴 뿐 스스로 움직이지 않는다 (움직임은 sheetPlayer.ts). 단위는 sheetMath.ts 와 같다.
 */
import { SHEET, sheetBox, sheetPixels, type Pt } from './sheetMath';

export type SheetKind = 'rough' | 'picture';
export interface SheetFrame {
  now: { src: string; kind: SheetKind };
  /** 맨 위 장 바로 아래 (null = 빈 종이) */
  under: { src: string; kind: SheetKind } | null;
  /** 비춰 볼 장 (맨 아래) */
  bottom: { src: string; kind: SheetKind };
  /** 내려오는 중이면 제자리까지 남은 거리, 놓여 있으면 0 */
  drop: number;
  fold: { dir: Pt; R: number; L: number } | null;
  lamp: number;
  /** 쌓인 장 수 (가장자리가 겹쳐 보인다) */
  count: number;
}
export interface SheetGl {
  has(src: string): boolean;
  load(src: string, bmp: ImageBitmap): void;
  draw(f: SheetFrame): void;
  dispose(): void;
}

const VERT = `#version 300 es
uniform vec4 uBox; out vec2 vP;
void main(){ vec2 q = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vP = vec2(uBox.x + q.x*uBox.z, uBox.y + (1.-q.y)*uBox.w); gl_Position = vec4(q*2.-1.,0,1); }`;
// kind: 0 빈 종이, 1 러프(종이에 겹쳐 찍는다), 2 그림
const FRAG = `#version 300 es
precision highp float;
in vec2 vP; out vec4 o;
uniform int uUnder, uNow, uBottom;
uniform float uA, uPx, uDrop, uL, uR, uLamp, uCount;
uniform vec2 uDir;
uniform sampler2D tUnder, tNow, tBottom;
const float PI = 3.14159265;
const vec3 DESK = vec3(.098,.106,.145);
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float box(vec2 p, vec2 a, vec2 b, float r){ vec2 q = abs(p-(a+b)*.5)-(b-a)*.5+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float cov(float d){ return clamp(.5-d/uPx,0.,1.); }
float page(vec2 p){ return box(p, vec2(-.03,-.076), vec2(1.03,uA+.03), .005); }
float holes(vec2 p){ vec2 q = p-vec2(.5,-.041); float d = length(q)-.0088; q.x = abs(q.x)-.27; return min(d, box(q,vec2(-.021,-.0056),vec2(.021,.0056),.0056)); }
float sheet(vec2 p){ return max(page(p), -holes(p)); }
vec3 paper(vec2 p){ return vec3(.984,.973,.941)*(1.-.02*noise(p*620.)-.012*noise(p*90.)); }
vec2 uv(vec2 p){ return vec2(p.x, p.y/uA); }
float inPic(vec2 p){ return cov(box(p, vec2(0), vec2(1,uA), 0.)); }
vec3 face(int kind, vec3 pic, vec2 p, float lamp){
  vec3 c = paper(p); if (kind == 0) return c;
  float f = box(p, vec2(0), vec2(1,uA), 0.);
  if (kind == 1) { c *= mix(vec3(1), pic, cov(f)); return mix(c, vec3(.47,.58,.74), .55*(1.-smoothstep(0.,uPx*1.3,abs(f)))); }
  if (lamp > 0.) { vec3 b = texture(tBottom,uv(p)).rgb; pic = mix(pic, uBottom == 1 ? pic*b*1.03 : mix(pic,b,.5), lamp); }
  return mix(c, pic, cov(f));
}
vec3 top(vec2 p){ return face(uNow, texture(tNow,uv(p)).rgb, p, uLamp); }
vec3 back(vec2 p){ vec3 c = paper(p+3.7); if (uNow == 2) c *= mix(vec3(1), mix(vec3(1), texture(tNow,uv(p)).rgb, .2), inPic(p)); return c*.975; }
vec4 curled(vec2 p){
  float d = dot(p,uDir)-uL;
  if (d > uR) return vec4(0);
  if (d > 0.) {
    float s = d/uR, th = asin(clamp(s,0.,1.));
    vec2 q = p+uDir*((PI-th)*uR-d), f = p+uDir*(th*uR-d);
    float b = cov(sheet(q)), a = cov(sheet(f));
    vec3 fr = top(f)*(.9-.3*s)*(1.-.34*exp(-max(page(q),0.)/.022));
    return vec4(mix(fr, back(q)*(.57+.36*sqrt(max(0.,1.-s*s))), b), max(a,b));
  }
  vec2 q = p+uDir*(PI*uR-2.*d); float b = cov(sheet(q)), a = cov(sheet(p));
  vec3 f = top(p)*(1.-.34*exp(-max(page(q),0.)/.022))*(1.-.10*exp(d/.05));
  return vec4(mix(f, back(q)*(1.-.07*exp(d/.05)), b), max(a,b));
}
void main(){
  vec2 p = vP; float v = length((p-vec2(.5,uA*.5))*vec2(.8,.675/uA)); vec3 c = DESK*(1.16-.4*v);
  float sh = page(p-vec2(.004,.012)); c *= 1.-.6*exp(-max(sh,0.)/.02);
  for (int i=3;i>0;i--) if (float(i) < uCount) { vec2 q = p-vec2(.0017,.0026)*float(i); float e = page(q); c = mix(c, vec3(.83,.815,.775)*(1.-.05*float(i)), cov(e)); c = mix(c, vec3(.5,.49,.46), .5*(1.-smoothstep(0.,uPx,abs(e+uPx*.5)))); }
  vec3 u = face(uUnder, texture(tUnder,uv(p)).rgb, p, 0.);
  float d = dot(p,uDir)-uL;
  if (d > uR) { vec2 e = p-uDir*(d-uR*.57); u *= 1.-.46*exp(-(d-uR)/(.03+uR*.9))*(1.-smoothstep(-.03,.05,page(e))); }
  vec2 n = p+vec2(0,uDrop);
  if (uDrop > 0.) u *= 1.-.4*exp(-max(page(n-vec2(.004,.02)),0.)/.035);
  c = mix(c, u, cov(sheet(p)));
  vec3 m = mix(vec3(.38,.4,.45), vec3(.86,.88,.92), smoothstep(-.052,-.032,p.y)*.35+.45*noise(vec2(p.x*900.,p.y*60.)));
  c = mix(c, m, cov(holes(p)+.0016));
  vec4 t = uDrop > 0. ? vec4(top(n), cov(sheet(n))) : curled(p);
  o = vec4(mix(c, t.rgb, t.a),1);
}`;
const KIND = { rough: 1, picture: 2 } as const;
/** 접히지 않은 종이: 금을 종이 밖에 둔다 */
const FLAT = { dir: [1, 0] as Pt, R: 0.02, L: 9 };

/** a = 높이/너비. WebGL2 가 없거나 셰이더가 안 되면 null (부르는 쪽이 평평한 그림으로). */
export function createSheetGl(canvas: HTMLCanvasElement, a: number): SheetGl | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl || gl.isContextLost()) return null;
  const shader = (type: number, text: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!; const parts = [shader(gl.VERTEX_SHADER, VERT), shader(gl.FRAGMENT_SHADER, FRAG)];
  for (const s of parts) gl.attachShader(prog, s);
  gl.linkProgram(prog); for (const s of parts) gl.deleteShader(s);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[bae] 작화지 그리기 준비 실패:', gl.getProgramInfoLog(prog)); gl.deleteProgram(prog); return null; }
  const vao = gl.createVertexArray(); gl.useProgram(prog); gl.bindVertexArray(vao);
  const at = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => { if (!at.has(name)) at.set(name, gl.getUniformLocation(prog, name)); return at.get(name)!; };
  const box = sheetBox(a);
  gl.uniform4f(u('uBox'), -SHEET.PAD.l, -SHEET.PAD.t, box.w, box.h); gl.uniform1f(u('uA'), a);
  gl.uniform1i(u('tUnder'), 0); gl.uniform1i(u('tNow'), 1); gl.uniform1i(u('tBottom'), 2);
  const textures = new Map<string, WebGLTexture>();
  const bind = (unit: number, src: string) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, textures.get(src) ?? null); };

  return {
    has: (src) => textures.has(src),
    load(src, bmp) {
      if (textures.has(src) || gl.isContextLost()) return;
      const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      textures.set(src, t);
    },
    draw(f) {
      const w = canvas.clientWidth; const h = canvas.clientHeight; if (gl.isContextLost() || !w || !h) return;
      const [W, H] = sheetPixels(w, h, window.devicePixelRatio);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);
      bind(0, (f.under ?? f.bottom).src); bind(1, f.now.src); bind(2, f.bottom.src);
      gl.uniform1i(u('uUnder'), f.under ? KIND[f.under.kind] : 0); gl.uniform1i(u('uNow'), KIND[f.now.kind]); gl.uniform1i(u('uBottom'), KIND[f.bottom.kind]);
      const fold = f.fold ?? FLAT;
      gl.uniform2f(u('uDir'), fold.dir[0], fold.dir[1]); gl.uniform1f(u('uL'), fold.L); gl.uniform1f(u('uR'), fold.R);
      gl.uniform1f(u('uPx'), box.w / W); gl.uniform1f(u('uDrop'), f.drop); gl.uniform1f(u('uLamp'), f.lamp); gl.uniform1f(u('uCount'), f.count);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      for (const t of textures.values()) gl.deleteTexture(t); textures.clear();
      gl.deleteVertexArray(vao); gl.deleteProgram(prog);
      // 화면에서 빠진 판만 놓아준다 (개발 실행은 붙였다 떼었다 다시 붙이므로 그때의 판은 살려 둔다)
      window.setTimeout(() => { if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext(); }, 0);
    },
  };
}
