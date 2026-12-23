import {
  AdditiveBlending, DoubleSide, Mesh, PlaneGeometry, RepeatWrapping,
  Scene, ShaderMaterial, WebGLRenderTarget, type Camera, type WebGLRenderer,
} from 'three';

// A small sheet of incident rays. Each wave bends the rays towards its crests.
// Evaluate the projected area analytically at the vertices to avoid flickering
// one-pixel derivative spikes when the projected triangles fold over.
const vertexShader = /* glsl */`
  uniform float t;
  varying float energy;
  void wave(vec2 uv, vec2 k, float phase, float strength, inout vec2 ray, inout mat2 J) {
    vec2 w=6.2831853*k;
    float a=dot(uv,w)+phase;
    float c=strength/dot(w,w);
    ray-=c*sin(a)*w;
    J-=c*cos(a)*mat2(w*w.x,w*w.y);
  }
  void main(){
    // Integer wave counts keep the tile seamless. Extend the mesh by a margin
    // so rays entering from outside the tile also hit the receiver.
    vec2 at=(uv-.5)*1.25+.5;
    vec2 ray=at;
    mat2 J=mat2(1.);
    wave(at,vec2(1.,4.), t*.87, .68,ray,J);
    wave(at,vec2(3.,-2.),-t*.68+.8, .53,ray,J);
    wave(at,vec2(4.,1.), t*.58+2.4, .41,ray,J);
    wave(at,vec2(-1.,2.),-t*.49+1.5, .39,ray,J);
    float area=abs(determinant(J));
    energy=.218/(.16+area);
    gl_Position=vec4(ray*2.-1.,0.,1.);
  }
`;

export function createCaustics() {
  const target = new WebGLRenderTarget(384,384,{
    depthBuffer:false, wrapS:RepeatWrapping, wrapT:RepeatWrapping,
  });
  const geometry = new PlaneGeometry(1,1,120,120);
  const seconds = {value:0};
  const material = new ShaderMaterial({
    vertexShader, uniforms:{t:seconds},
    fragmentShader:'varying float energy; void main(){gl_FragColor=vec4(vec3(energy),1.);}',
    blending:AdditiveBlending, transparent:true, side:DoubleSide, depthTest:false, depthWrite:false,
  });
  material.forceSinglePass=true;
  const scene=new Scene();
  const surface = new Mesh(geometry,material);
  surface.frustumCulled=false;
  scene.add(surface);
  let last=-1;
  return {
    texture:target.texture,
    project(renderer:WebGLRenderer,camera:Camera,time:number) {
      if(time===last) return;
      last=seconds.value=time;
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
    },
    dispose(){ geometry.dispose(); material.dispose(); target.dispose(); },
  };
}

