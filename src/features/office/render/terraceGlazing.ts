/** 창문만 따로 칠하는 1바이트 지도. 벽과 간판은 0, 유리는 위에서 아래로 1~255. */
import { DataTexture, RedFormat, Vector4 } from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import type { TerraceTone } from './terraceSky.js';
import { officeColor } from './officeColor.ts';

// litTerrace가 주는 해와 구름, 카메라 방향을 함께 쓴다. 유리의 점 격자는 정면 그림에 고정한다.
// 해가 진 직후에도 지평선의 잔광은 남고 달빛이 석양의 반짝임으로 바뀌지 않는다.
const REFLECT = `
 if(tdWindow.x>0.||tdSky.w>0.){
  float pane=texture2D(tdPane,vMapUv).r;
  if(pane>0.){
   vec3 eye=normalize(cameraPosition-tlW);
   vec2 px=floor(vMapUv*vec2(textureSize(tdPane,0)));
   float bay=tlBayer(px);
   if(tdWindow.x>0.){
    // 칼리오페 창 한 칸은 15×14점. 면마다 조금씩 다른 각도와 유리 가장자리의 굴절.
    vec2 panel=vec2(px.x,189.-px.y);
    vec2 tile=floor(panel/vec2(15.,14.));
    float salt=tlHash(tile);
    vec2 bow=fract((panel+.5)/vec2(15.,14.))-.5;
    vec2 prism=vec2(salt-.5,tlHash(tile+3.)-.5)*3.4+bow*abs(bow)*6.;
    // 이 면은 -Z를 보고 가로 격자가 -X로 증가한다. 시선의 반사 방향으로 건너편 벽을 읽는다.
    // 비스듬한 시점이나 위에서 내려다보는 시점에서도 폭이 끝없이 늘어나지 않게 한다.
    vec2 r=px+prism+vec2(eye.x,-eye.y)*vec2(101.,61.)/max(.73,-eye.z);
    float block=floor((r.x+23.)/109.);
    float roof=125.+floor(tlHash(vec2(block,8.))*5.)*8.;
    float rim=r.y-roof;
    float high=smoothstep(-1.5,1.5,rim);
    float edge=1.-smoothstep(.5,2.3,abs(rim));
    // 층별 콘크리트 선반과 기둥, 어두운 사무실 안쪽의 띠창. 간격은 원래 창틀과 다르다.
    vec2 cell=vec2(r.x+block*12.,rim)/vec2(16.,25.);
    vec2 inset=abs(fract(cell)-.5);
    float column=smoothstep(.33,.48,inset.x);
    float sill=smoothstep(.26,.43,inset.y);
    float frame=max(sill,column*.83);
    float lamp=tlHash(floor(cell));
    float centerWeight=1.-smoothstep(.4,.65,abs(eye.x-.18));
    float day=tdWindow.y;
    float trim=tlStep(.48*frame+.19*lamp+.33*edge,bay,6.);
    vec3 facade=mix(vec3(.025,.066,.116),vec3(.40,.59,.69),trim)*(.45+.55*day);
    float lit=step(.83,lamp)*(1.-frame)*(1.-day);
    facade+=lit*mix(vec3(.22,.45,.6),vec3(.64,.47,.26),step(.94,lamp));
    // 테라스 그림자와 같은 구름 두께·이동량을 읽는다. 비가 오면 잔광이 더 넓고 대비는 약해진다.
    vec2 vapour=texture2D(tlCloudMap,(r*vec2(.44,1.37)+tlCloud.xy+vec2(72.,16.))/256.).rg;
    float cloud=tlStep(smoothstep(.07,.84,vapour.x)*(1.-smoothstep(tlCloud.z-.08,tlCloud.z+.08,vapour.y)),bay,4.);
    vec3 sky=tdSky.rgb*(vec3(.34,.61,.75)+vec3(.27,.24,.20)*cloud);
    vec3 tdReflection=mix(facade,sky,high)+vec3(.072,.109,.126)*edge;
    tdReflection=mix(tdReflection,tdSky.rgb*.48,.1*tdWindow.z+.08*tdWindow.w);
    // 위층은 청록색 반사, 아래층은 커튼과 미용실 안쪽이 더 잘 비친다. 켜진 등과 밝은 실내를 보존한다.
    float top=smoothstep(74.,84.,px.y);
    float fresnel=1.-abs(eye.z);
    float strength=(.22+.14*centerWeight+.24*fresnel+.093*salt)*(.45+.55*top);
    float glow=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
    strength*=1.-.90*smoothstep(.43,.77,glow);
    outgoingLight=mix(outgoingLight,tdReflection,strength);
    if(tdSky.w>0.){
     // 건물 뒤로 지는 해의 잔광. 유리마다 빛나는 높이가 반복되지 않도록 지붕 뒤 한 줄만 비춘다.
     float sun=1.-smoothstep(.12,.95,abs(eye.x+tlSun.x));
     float horizon=1.-smoothstep(3.,36.,abs(r.y-156.+12.*eye.y));
     float gleam=tlStep(horizon*(1.-.48*cloud),bay,6.);
     vec3 amber=mix(vec3(.83,.38,.42),vec3(1.,.84,.51),gleam*(.71+.29*sun));
     float afterglow=(.09+high*.17+gleam*(.26+.22*sun)*(.32+.68*high));
     outgoingLight=mix(outgoingLight,amber,tdSky.w*afterglow*(.78+.36*salt));
    }
   }else{
    float facing=max(0.,dot(tlN,tlSun.xyz));
    float beam=tlSun.w*step(.9,tlSunColor.r)*facing*(1.-tlShadow(tlW,bay));
    float yaw=eye.x*tlN.z;
    float mirror=1.-smoothstep(.15,1.15,abs(eye.x+tlSun.x));
    // 유리에 비친 노을 띠. 이웃한 창 사이로 이어지다가 창틀에서 끊어진다.
    float shift=.085*sin(px.x*.078+3.*yaw);
    float dist=abs(pane-(.48+shift+.13*yaw+.21*(eye.y-.4)));
    // 난간 높이에서는 여러 층의 유리가 같은 지평선을 비춘다.
    float railing=1.-smoothstep(1.55,6.,cameraPosition.y);
    dist=mix(dist,abs(eye.y+.078+.34*shift+.048*yaw)*1.83,railing);
    float band=tlStep(1.-smoothstep(.02,.235,dist),bay,4.);
    vec3 rose=mix(tdSky.rgb,vec3(.97,.36,.49),.61);
    vec3 gold=mix(tdSky.rgb,vec3(1.,.93,.73),min(.8,beam*mirror));
    float weight=(.21+.62*band+.33*beam*mirror)*tdSky.w*(1.-.24*railing);
    outgoingLight=mix(outgoingLight,mix(rose,gold,band),min(.93,weight));
   }
  }
 }
`;

export class TerraceGlazing {
  readonly mask: DataTexture;
  private readonly sky = new Vector4();
  private readonly window = new Vector4();
  private readonly dots: Uint8Array;

  private readonly curtainWall: boolean;

  constructor(w: number, h: number, curtainWall = false) {
    this.curtainWall = curtainWall;
    this.dots = new Uint8Array(w * h);
    this.mask = new DataTexture(this.dots, w, h, RedFormat);
    this.mask.needsUpdate = true;
  }

  /** 일반 상가는 노을에만 마스크를 갱신한다. 통유리 정면 한 장만 낮·밤의 실내등 변화도 반영한다. */
  begin(tone: TerraceTone): void {
    const rgb = officeColor(tone.sky[2]);
    this.sky.set(rgb.r, rgb.g, rgb.b, tone.dusk * (1 - tone.n) * (1 - tone.over * .6));
    this.window.set(this.curtainWall ? 1 : 0, 1 - tone.n, tone.over, tone.wet ? 1 : 0);
    if (this.curtainWall || this.sky.w > 0) {
      this.dots.fill(0);
      this.mask.needsUpdate = true;
    }
  }

  /** 그림판의 좌상단 기준. 마지막 창이 그림 끝에서 잘려도 다음 줄로 새지 않게 한다. */
  pane(x: number, y: number, w: number, h: number, clear = false): void {
    if (!this.curtainWall && this.sky.w <= 0) return;
    const { width, height } = this.mask.image;
    const left = Math.max(0, x), right = Math.min(width, x + w);
    if (left >= right) return;
    for (let j = 0; j < h; j++) {
      if (y + j < 0 || y + j >= height) continue;
      const at = (height - y - j - 1) * width;
      this.dots.fill(clear ? 0 : Math.round(255 * (j + .5) / h), at + left, at + right);
    }
  }

  /** 정면 하나의 기존 그리기에 반사를 합친 후 litTerrace의 조명·그림자·안개를 함께 입힌다. */
  compile(shader: WebGLProgramParametersWithUniforms): void {
    shader.uniforms.tdPane = { value: this.mask };
    shader.uniforms.tdSky = { value: this.sky };
    shader.uniforms.tdWindow = { value: this.window };
    shader.fragmentShader = 'uniform sampler2D tdPane; uniform vec4 tdSky,tdWindow;\n' + shader.fragmentShader
      .replace('#include <opaque_fragment>', REFLECT + '\n#include <opaque_fragment>');
  }
}

/** 켜진 방에서 밝은 유리와 어두운 턱의 경계에만 두 단계의 빛을 둔다. */
export function paintWindowLight(
  c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  light: string, strength: number, flush = false,
): void {
  if (strength <= 0) return;
  const sill = y + h - (flush ? 2 : 0);
  c.fillStyle = light;
  c.globalAlpha = strength * .65;
  c.fillRect(x - 1, sill, w + 2, 1);
  c.globalAlpha = strength * .31;
  c.fillRect(x, sill + 1, w, 1);
  c.globalAlpha = strength * .20;
  c.fillRect(x - 1, y + 1, 1, sill - y - 1);
  c.fillRect(x + w, y + 1, 1, sill - y - 1);
  c.globalAlpha = 1;
}
