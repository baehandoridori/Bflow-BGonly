/** 유체 계산(gasGpu.ts · crazyAir.ts)이 함께 쓰는 WebGL2 도구: 그림판 열기 · 셰이더 묶기 · 값을 담는 그림. */

export interface GlPass { program: WebGLProgram; at(name: string): WebGLUniformLocation | null }
export interface GlLayer { texture: WebGLTexture; buffer: WebGLFramebuffer }

/** 화면을 꽉 채우는 세모 하나를 올려 둔 WebGL2. 반정밀 그림판을 쓸 수 없는 PC 면 null 이다. */
export function openGl(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) { closeGl(gl); return null; }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  return gl;
}

export const closeGl = (gl: WebGL2RenderingContext): void => { gl.getExtension('WEBGL_lose_context')?.loseContext(); };

export function glPass(gl: WebGL2RenderingContext, source: string): GlPass {
  const program = gl.createProgram();
  const add = (type: number, text: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('셰이더를 만들 수 없다');
    gl.shaderSource(shader, text); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? '셰이더 오류');
    gl.attachShader(program, shader); gl.deleteShader(shader);
  };
  add(gl.VERTEX_SHADER, '#version 300 es\nlayout(location = 0) in vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }');
  add(gl.FRAGMENT_SHADER, source);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? '연결 오류');
  const found = new Map<string, WebGLUniformLocation | null>();
  return { program, at: (name) => { if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name)); return found.get(name)!; } };
}

export function glTexture(gl: WebGL2RenderingContext, linear: boolean): WebGLTexture {
  const texture = gl.createTexture(), filter = linear ? gl.LINEAR : gl.NEAREST;
  if (!texture) throw new Error('그림판을 만들 수 없다');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/** 셰이더가 값을 적어 넣는 그림 한 장. */
export function glLayer(gl: WebGL2RenderingContext, format: number, w: number, h: number, linear: boolean): GlLayer {
  const texture = glTexture(gl, linear), buffer = gl.createFramebuffer();
  if (!buffer) throw new Error('그림판을 만들 수 없다');
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('그림판을 쓸 수 없다');
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  return { texture, buffer };
}
