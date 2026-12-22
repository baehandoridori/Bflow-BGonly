import {
  Mesh, NearestFilter, NoBlending, ShaderMaterial, WebGLRenderTarget,
  type Camera, type PlaneGeometry, type Scene, type WebGLRenderer,
} from 'three';

/**
 * 빗줄기와 데크 반사는 이미 한 도트의 중심과 깊이를 기준으로 계산한다.
 * 2배 이상 확대되면 도트마다 한 번만 계산하고 색을 가장 가까운 점으로 복제한다.
 * 그림판 크기와 반사 탐색 횟수, 날씨의 갱신 주기는 그대로 둔다.
 */
export class TerraceRainPass {
  private readonly target = new WebGLRenderTarget(1, 1, {
    minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
  });
  private readonly copy: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(geometry: PlaneGeometry) {
    this.copy = new Mesh(geometry, new ShaderMaterial({
      uniforms: { wetColor: { value: this.target.texture } },
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D wetColor; void main(){gl_FragColor=texture2D(wetColor,vUv);}',
      transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
    }));
    this.copy.frustumCulled = false;
  }

  draw(renderer: WebGLRenderer, scene: Scene, camera: Camera, material: ShaderMaterial, w: number, h: number): number {
    const prev = renderer.getRenderTarget(), blending = material.blending;
    this.target.setSize(w, h);
    // 중간 그림에는 그대로 쓰고 보드 위에 합성할 때만 알파를 적용한다.
    let calls: number;
    try {
      material.blending = NoBlending;
      renderer.setRenderTarget(this.target);
      renderer.render(scene, camera);
      calls = renderer.info.render.calls;
    } finally {
      material.blending = blending;
      renderer.setRenderTarget(prev);
    }
    renderer.render(this.copy, camera);
    return calls + renderer.info.render.calls;
  }

  dispose(): void {
    this.target.dispose();
    this.copy.material.dispose();
  }
}
