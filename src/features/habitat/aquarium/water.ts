// Art textures already contain display RGB. The last pass grades all layers on
// a single low-resolution lattice, preserving ink, outlines and color ramps.
export const vertex = /* glsl */`
varying vec2 vUv;
void main(){
  gl_Position = vec4(position.xy,0.,1.);
  vUv=uv;
}`;
export const fragment = /* glsl */`
uniform sampler2D artwork;
uniform sampler2D lightField;
uniform sampler2D creatures;
uniform sampler2D room, panorama;
uniform vec2 pad;
uniform float seconds, aspect, sun, dusk, lamps, algae;
uniform vec3 skyTop, skyMid, skyLow, sunlight, shade, haze;
uniform float windowLight, ambient, ceiling;
uniform float gain, rays, warmth, cloud, direction, dawn, solarPhase;
uniform int lampCount, tetraCount;
uniform vec2 orbs[13], focus, anchor, tetras[16], jellies[3];
uniform vec3 impact;
uniform float zoom, closeup;
uniform sampler2D calm;
varying vec2 vUv;
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float glow(vec2 d,float width){
  return exp(-dot(d,d)*width);
}
// Same 4 by 4 Bayer order as the terrace. Only the narrow boundary between
// two light levels can dither. Keep the lattice fixed in glass coordinates.
float threshold(vec2 p){
  const float order[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  ivec2 i=ivec2(mod(floor(p),4.));
  return ((order[i.x+i.y*4]+.5)/16.-.5)*.18;
}
float stepsOf(float value,float count,float edge){
  return floor(max(0.,value)*count+.5+edge)/count;
}
vec3 grade(vec3 color) {
  return color*gain*(1.+warmth*vec3(.48,.05,-.56));
}
vec3 finish(vec3 color) {
  return floor(clamp(color,0.,1.)*47.+.5)/47.;
}
vec3 office(vec2 uv, float t) {
  vec2 tex=(uv+pad)/(1.+2.*pad);
  vec4 roomPixel=texture2D(room,vec2(tex.x,1.-tex.y));
  float night=1.-sun;
  vec3 view=texture2D(panorama,vec2(tex.x,1.-clamp((uv.y+.25)/.545,0.,1.))).rgb;
  if(windowLight<.15 || (windowLight<.9 && fract(uv.y*22.)<.48))
    view=mix(view,shade*.69,.8);
  vec3 b=roomPixel.rgb;
  vec3 color=b*mix(vec3(.26,.31,.49),vec3(.94,.96,1.),sun);
  color+=(dusk*vec3(.28,.09,.0)+dawn*vec3(-.13,.02,.15))*b.r*windowLight;
  color=mix(color,b,.53*ceiling)*(.69+.19*ceiling+.14*ambient);
  float fromWindow=1.-smoothstep(.26,.64,uv.y);
  color+=sunlight*fromWindow*.055*windowLight;
  // Cool monitor emission and the spill of the water on the wooden cabinet.
  float screen=step(.59,b.b)*smoothstep(.09,.33,b.b-b.r)*step(1.,uv.x);
  color+=b*screen*(.08+night*.32);
  vec2 outside=max(abs(uv-.5)-.5,0.)*vec2(aspect,1.);
  float spill=exp(-length(outside)*11.)*(.09+lamps*.20)*(.87+.13*sin(uv.x*24.+t));
  color+=mix(vec3(.05,.53,1.),vec3(.15,.92,.94),sun)*spill;
  if(uv.y>1. && uv.x>0. && uv.x<1.){
    vec3 reflected=texture2D(artwork,vec2(uv.x+sin(uv.y*140.+t)*.005,(uv.y-1.)*1.9)).rgb;
    color+=reflected*vec3(.25,.63,.91)*spill;
  }
  return roomPixel.a<.5 ? view : color;
}
// One continuous light field folds at the back of the sand bank. Perspective
// stretches the same crests horizontally across the foreground.
float caustics(vec2 p, float floorDepth) {
  float z=floorDepth*3.75/(1.+1.4*floorDepth);
  vec2 at=vec2((p.x-.5*aspect)*(1.-z*.31)+p.y*.15,p.y*.83+z);
  vec2 uv=at/1.14+vec2(.12,.33);
  uv.y+=.085*sin(3.2*at.x+.25*seconds);
  uv.x+=.034*sin(4.8*at.y-.23*seconds);
  vec2 blur=vec2(.0025,.0025+floorDepth*.011);
  float energy=texture2D(lightField,uv).r*.4;
  energy+=.15*(texture2D(lightField,uv+blur).r+texture2D(lightField,uv-blur).r+
               texture2D(lightField,uv+vec2(blur.x,-blur.y)).r+texture2D(lightField,uv+vec2(-blur.x,blur.y)).r);
  return smoothstep(.17,.82,energy)*.75+energy*.25;
}
void main(){
  vec2 uv=(vec2(vUv.x,1.-vUv.y)-.5)/zoom+anchor;
  float t=seconds;
  if(any(greaterThan(abs(uv-.5),vec2(.5)))) {
    gl_FragColor=vec4(finish(grade(office(uv,t))),1.);
    return;
  }
  vec2 scale=vec2(aspect,1.), p=uv*scale;
  float swell=sin(p.x*12.3-t*.83)+.56*sin(p.x*19.4+t*1.09+.6);
  float shimmer=.58+.27*cos(p.x*12.3-t*.83)+.14*cos(p.x*19.4+t*1.09+.6);
  float crest=texture2D(lightField,vec2(.93*p.x,.1)).r;
  float surface=.029+.0068*swell+.004*crest;
  float y=uv.y-surface;
  vec2 sampleUV=vec2(uv.x,1.-uv.y);
  if(y<0.) sampleUV.y=1.-surface+y*1.9;
  vec4 animal=texture2D(creatures,sampleUV);
  if(y<0.) animal.a*=.28;
  // Refraction only bends the rear scenery. The fish layer stays on the exact
  // pixel grid used for picking and the giant visitors distort behind it.
  vec2 texel=1./vec2(textureSize(artwork,0));
  vec2 slope=vec2(sin(p.y*61.+t*1.53+sin(p.x*11.-t*.86)),cos(p.x*31.+t*1.12));
  float lens=exp(-abs(y)*10.)*1.94+.36;
  vec2 bend=slope*lens+vec2(.32*sin(p.x*9.+p.y*23.-t*.7),.12*cos(p.y*11.+t));
  float lip=0.;
  if(impact.z>0. && impact.z<1.){
    vec2 delta=(uv-impact.xy)*scale;
    float d=length(delta);
    float edge=d-impact.z*.48;
    lip=exp(-edge*edge*1320.)*(1.-impact.z);
    bend+=delta*vec2(1.,-1.)/max(.01,d)*sin(edge*111.+.9)*lip*4.;
  }
  vec2 refracted=sampleUV+floor(.5+bend)*texel;
  vec3 base=texture2D(artwork,refracted).rgb;
  // Close up, sink the scenery into its own averaged water. The fish layer is
  // untouched, so at the normal distance nothing here changes a pixel.
  if(closeup>0.) base=mix(base,texture2D(calm,sampleUV).rgb,.62*closeup);
  float ink=smoothstep(.09,.33,max(base.g,base.r*.69));
  float night=1.-sun;
  float h=max(0.,y);
  float volume=exp(-h*1.8);
  float edgeNoise=threshold(uv/texel)*.46;
  float sand=smoothstep(.76,.81,uv.y);
  float glass=windowLight*(1.-.55*cloud);
  // Keep the original cool water at sunset. Let the low, golden sun reach
  // the crest, shoals and sand locally without tinting deep water pink.
  float evening=max(0.,dusk-dawn)*windowLight;
  float gold=evening*(1.-.77*cloud);
  float warm=dusk*windowLight-.87*evening;
  // Sky and shade are the actual Seoul terrace stops. Water remains cool
  // under the arch even when the sun is low and the surface turns apricot.
  float luma=dot(base,vec3(.25,.60,.15));
  vec3 lit=base*mix(vec3(.40,.43,.76),vec3(.98,1.,1.),sun);
  lit*=.69+.115*ceiling+.19*ambient+.12*lamps;
  vec3 depthColor=mix(shade,haze,volume);
  vec3 color=mix(lit,depthColor*(.26+.76*luma),.13+.14*cloud);
  color=mix(color,vec3(.052,.052,.17)+luma*vec3(.175,.24,.38),night*.54);
  color+=night*lamps*base*vec3(.09,.09,.17);
  float stone=1.-smoothstep(.015,.17,base.r-base.b);
  float distanceTint=stone*(1.-sand)*smoothstep(.06,.29,base.b);
  color=mix(color,shade*(.17+luma*.81)+vec3(.27,.08,.09)*luma,warm*(.17+.30*distanceTint));
  color*=mix(vec3(1.),vec3(1.13,.89,.87)+vec3(-.13,.02,.19)*dawn,warm);
  color+=vec3(.083,.011,.004)*volume*ink*warm;
  color+=mix(skyMid,skyLow,.37)*ink*volume*(.048+.19*warm)*glass;
  vec3 eveningBase=base*vec3(1.23,.77,.79)+vec3(.007,.005,.034);
  vec3 clearWater=eveningBase*(.76+.08*ceiling+.16*ambient+.06*lamps);
  color=mix(color,clearWater,.93*gold);
  float source=(.52+.22*direction+.057*sin(t*.114))*aspect;
  float s=(p.x-source+h*(.14+direction*.58))/(1.+h*.48);
  float bands=.52+.235*sin(16.*s+t*.34)+.125*sin(34.*s-.55*t+.7*sin(9.*s+t*.33));
  float shaft=texture2D(lightField,vec2(1.26*s+.39,.18+h*.024)).r;
  bands+=.34*(shaft-.18)+.07*cos(s*59.+.6*sin(12.*s-t*.44)+t*.39);
  float lane=max(0.,.5+.49*sin(13.*s+sin(t*.45))+.21*cos(s*26.+t*.38));
  float envelope=.19+.81*exp(-s*s*2.7);
  float beam=max(0.,bands*.75+lane*.37-.24)*envelope*volume*rays;
  float lamp=lamps*(glow(vec2(uv.x-.22,h*.42),45.)+glow(vec2(uv.x-.78,h*.42),45.));
  vec3 tint=mix(vec3(.51,.53,.90),mix(vec3(.51,.93,.95),sunlight,.32),sun);
  tint=mix(tint,mix(sunlight,skyLow,.32),warm);
  tint=mix(tint,vec3(1.,.73,.87),dawn*.67);
  tint=mix(tint,skyMid,.08+.31*cloud);
  tint=mix(tint,vec3(1.,.72,.34),gold);
  float thinRay=pow(max(0.,.5+.5*sin(s*75.+1.5*sin(s*12.-t*.45)+t*.66)),9.);
  // Share the same projected pattern on the back and on the sand, even on
  // a moving camera. Only the lighting is stepped, never time or wave phase.
  float underside=exp(-h*18.);
  float net=caustics(p,max(0.,uv.y-.765));
  float intensity=(.13+.39*sun+.28*lamps)*(.65+.35*envelope)*(.24+.76*rays);
  float veil=mix(.18,.076,smoothstep(.06,.57,h));
  float sunlit=beam*(.10+.34*sun+.071*lamps+.15*thinRay)+volume*envelope*.057*rays;
  float direct=mix(sunlit,stepsOf(sunlit,7.,edgeNoise),.36);
  float bounce=net*intensity*(veil+.32*sand+.22*underside);
  vec3 causticLight=mix(tint,sunlight,sand*sun*.7);
  color*=1.-sand*intensity*(1.-net)*.16;
  color+=ink*(tint*(direct+lip*.26)+causticLight*bounce);
  color+=ink*mix(skyLow,skyMid,.45)*warm*volume*(.033+.16*envelope);
  vec3 lightGold=vec3(1.,.66,.27);
  float shaftGlow=glow(vec2(s,h),9.)*rays;
  color+=ink*gold*(lightGold*(.17*beam+.16*shaftGlow+.23*lamp+.12*sand*net)
          +vec3(.31,.077,.026)*volume*(.4+.6*envelope));
  // Under the rim, reflect the windows and strip lights as small horizontal
  // facets. Leave dark troughs between the warm crests.
  float glint=texture2D(lightField,vec2(.8*p.x,.14+abs(y)*5.)).r;
  float ripples=texture2D(lightField,vec2(p.x*1.42-t*.037,.57+abs(y)*11.)).r;
  float reflection=stepsOf((glint*.43+ripples*.36+shimmer*.19)*exp(-abs(y)*15.),8.,edgeNoise);
  color+=tint*reflection*(.27+.39*sun)*(.43+.57*glass);
  // Thin dark gaps break up the reflection of the sky on the waterline.
  float facet=step(.37,ripples)*step(.24,glint);
  color*=1.-(.18+.12*warm)*facet*exp(-abs(y)*18.);
  color-=vec3(.14,.075,.068)*step(.72,ripples)*exp(-abs(y)*26.);
  color+=tint*underside*(shimmer*.52+crest*.38)*(.12+.15*sun);
  // Fade the studio windows into the edges of the pane. Their reflection
  // disappears when the blinds are closed. Nothing is stamped over a face.
  float pane=fract(uv.x*5.6+uv.y*.6+direction*.21);
  float glassLine=step(.04,pane)*(1.-step(.064,pane))+.50*step(.08,pane)*(1.-step(.185,pane));
  color+=skyLow*glassLine*glass*volume*(.05+.09*warm)*smoothstep(.16,.49,abs(uv.x-.5));
  // Soft shoulder on incident light keeps the crests coloured under a
  // noon sun. Preserve the full range of the point lights and fish below.
  vec3 hot=max(color-.72,vec3(0.));
  vec3 shoulder=min(color,vec3(.72))+.30*hot/(.30+hot);
  color=mix(shoulder,color,gold*vec3(.68,.53,.39));
  // Bright coral tips, warm lamps and bioluminescence. Accumulate local
  // contributions before quantising brightness, not the individual channels.
  float coral=smoothstep(.55,.86,base.r)*smoothstep(.0,.2,base.b-base.g)*smoothstep(.45,.75,uv.y);
  float polyp=smoothstep(.63,.9,base.r)*smoothstep(.45,.8,base.g)*smoothstep(.32,.67,uv.y);
  color+=night*vec3(.88,.28,.5)*coral*.58;
  color+=night*vec3(.71,.43,.15)*polyp*(.52+.09*sin(uv.x*118.+t*1.1));
  color+=night*vec3(.08,.33,.53)*smoothstep(.65,.99,base.b)*base.g*.56;
  vec3 local=vec3(.25,.31,.45)*lamp*(.24+.20*night);
  for(int i=0;i<13;i++){
    if(i>=lampCount) break;
    vec2 d=p-orbs[i]*scale;
    float r2=dot(d,d);
    if(r2<.049) local+=vec3(1.,.58,.20)*(.47+.41*night)*(.59*exp(-120.*r2)+.73*exp(-1110.*r2))*(.96+.04*cos(4.*t+float(i)));
  }
  if(night>.01) for(int i=0;i<16;i++){
    if(i>=tetraCount) break;
    vec2 d=(uv-tetras[i])*vec2(aspect*.5,1.);
    if(dot(d,d)<.003) local+=night*vec3(.06,.30,.45)*glow(d,2300.);
  }
  for(int i=0;i<3;i++){
    vec2 d=(uv-jellies[i])*scale;
    if(dot(d,d)<.053) local+=vec3(.76,.36,.91)*(.17+.48*night)*(.14*glow(d,106.)+glow(d,980.))*(.84+.16*sin(t*2.+float(i)));
  }
  float power=max(local.r,max(local.g,local.b));
  local*=mix(1.,stepsOf(power,6.,edgeNoise)/max(.001,power),.43);
  color+=local*(.27+.73*ink)*(1.-.55*closeup);
  color+=vec3(.54,.93,1.)*glow(p-focus*scale,113.)*(.075+.12*night)*ink;
  // Pull busy reef colours back a little and project a narrow contact shadow
  // from the fish alpha. Neither the painted pixels nor the pick mask change.
  float objectValue=dot(color,vec3(.24,.64,.12));
  float reef=smoothstep(.17,.55,h)*(1.-.55*sand);
  color=mix(color,vec3(.64,.81,1.02)*objectValue,reef*.265);
  color*=1.-reef*.072;
  if(animal.a<.5) {
    float shadowMask=texture2D(creatures,sampleUV+texel*vec2(-.8,1.1)).a;
    float edgeLight=texture2D(creatures,sampleUV-texel*vec2(-.5,.6)).a;
    color*=1.-shadowMask*.35;
    color+=vec3(.075,.135,.15)*edgeLight*(1.-clamp(objectValue,0.,1.))*(1.-shadowMask);
  }
  // The fish have their own key and fill. Keep the white belly, cheek and
  // eye readable. Highlights move across the actual sprite texels.
  if(animal.a>0.) {
    vec3 paint=animal.rgb;
    float brightness=max(paint.r,max(paint.g,paint.b));
    float mask=smoothstep(.15,.54,brightness);
    vec3 diffuse=paint*mix(vec3(.59,.62,.86)+.12*lamps,vec3(.96,.97,1.),sun);
    diffuse*=.88+.07*ceiling+.11*lamps;
    diffuse+=paint*mask*(.045+.085*night);
    diffuse=mix(diffuse,diffuse*vec3(1.14,.85,.82)+shade*mask*.10,.87*warm);
    diffuse+=paint*vec3(.112,.055,.004)*gold;
    float caustic=stepsOf(clamp(net*.52+beam*.7+.10*lamp,0.,1.),3.,edgeNoise);
    vec3 sheen=(1.-paint*.76)*(.18*tint*caustic+.33*local);
    color=mix(color,diffuse+sheen*mask,animal.a);
  }
  float film=algae>0. ? noise(p*9.+.28*noise(p*67.)) : 0.;
  float edge=smoothstep(.31,.52,abs(uv.x-.5))+.46*smoothstep(.72,1.,uv.y);
  float stain=smoothstep(.96-.39*algae,.99-.39*algae,film+edge*.19);
  color=mix(color,vec3(.26,.39,.14)+.086*film,algae*(.31+.42*stain));
  color*=1.-edge*.22;
  if(abs(y)<.007) color=mix(tint*(.92+sun*.14+.25*shimmer+.22*crest),color,smoothstep(.001,.007,abs(y)));
  if(y<0.) color*=vec3(.61,.82,.95);
  // Preserve the original palette of paintings while tinting the surrounding water.
  gl_FragColor=vec4(finish(mix(grade(color),color,animal.a*.76)),1.);
}
`;
