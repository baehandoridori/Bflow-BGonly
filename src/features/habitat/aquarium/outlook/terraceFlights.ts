// 원경의 좌표로 계산하므로 시점을 한 바퀴 돌려도 같은 비행기와 새가 이어진다.
export function terraceJet(seconds: number) {
  const pass = Math.floor((seconds + 22) / 171);
  const age = seconds + 22 - pass * 171;
  const direction = pass % 2 === 0 ? 1 : -1;
  // 정면을 지나는 고도 높은 항로. 끝에서 뒤바뀌기 전에 기체와 남은 비행운이 모두 옅어진다.
  const slope = direction > 0 ? .134 : .077;
  return {
    x: (direction > 0 ? -112 : 755) + direction * age * 4.4,
    y: (direction > 0 ? 29 : 8) - slope * age * 4.4,
    alpha: Math.max(0, Math.min(1, age / 10, (148 - age) / 12)),
    direction, age, slope,
  };
}

/** 새떼의 진행 방향과 간격. 가을·봄은 기러기 대열, 그 밖의 계절은 동네 새 서너 마리. */
export function terraceFlock(month: number, fall: number) {
  const spring = fall === 1 || (!fall && month >= 2 && month <= 4);
  const autumn = fall === 2 || (!fall && month >= 8 && month <= 10);
  return { direction: spring ? -1 : 1, count: spring || autumn ? 11 : 4 };
}

export const TERRACE_FLIGHT_GLSL = `
 uniform vec4 jet,flock;
 uniform vec2 wake;
 // 먼 항로의 양 날개가 남기는 두 줄. 지나간 자리는 바람에 퍼지며 작은 조각으로 풀린다.
 vec3 jetTrail(vec3 col,float x,float y){
  float behind=wrapd(jet.x,x)*jet.w;
  if(behind<7.||behind>238.||y>45.||y< -76.)return col;
  float age=behind/4.4;
  float fade=smoothstep(0.,3.,wake.x-age)*(1.-smoothstep(16.,54.,age));
  float py=y-jet.y-behind*wake.y;
  if(fade<=0.||abs(py)>12.)return col;
  // 지도에 고정한 결을 조금씩 흘려 보낸다. 프레임마다 점을 새로 뿌리지 않는다.
  float along=jet.x-behind*jet.w;
  float n=vn1(along/18.);
  float r=vn1(along/6.);
  float spread=age/54.;
  float offset=spread*((n-.5)*8.+(r-.5)*3.);
  float width=.66+spread*spread*(1.8+n*2.4);
  float distanceToTrail=abs(abs(py-offset)-.95);
  if(distanceToTrail>width+.32)return col;
  float amount=(1.-smoothstep(width*.48,width+.32,distanceToTrail))*fade;
  float alpha=amount*(.91-spread*.6+spread*(r-.46));
  vec3 vapour=mix(cloudLit,sunDisc,.46+.32*dusk);
  return mix(col,vapour,alpha*jet.z*(1.-night)*smoothstep(6.,13.,behind)*.73);
 }
 vec3 aircraft(vec3 col,vec4 flight,float x,float y){
  // 기체마다 동일한 한 칸을 기준으로 잡아 한 점짜리 날개와 항법등이 깜빡이지 않게 한다.
  float px=wrapd(x,floor(flight.x+.5))*flight.w,py=y-floor(flight.y+.5);
  if(abs(px)>9.||abs(py)>5.)return col;
  bool tail=px<=-4.&&px>=-6.&&py<0.&&py>=-3.&&px-.5*py<=-3.;
  bool body=py==0.&&abs(px)<=6.;
  bool wing=abs(py)>=1.&&abs(py)<=4.&&abs(px+.7*abs(py))<1.5-abs(py)*.12;
  if(body||tail||wing){
   vec3 paint=tail?vec3(.69,.32,.32):wing&&py>0.?vec3(.34,.4,.53):mix(vec3(.91,.95,.99),sunDisc,.65*dusk);
   col=mix(col,mix(paint,vec3(.13,.15,.22),night),flight.z);
  }
  if(px==-3.&&py==4.&&fract(seconds*.8)<.17)col=mix(col,vec3(1.,.31,.23),flight.z);
  if(px==5.&&py==-1.)col=mix(col,vec3(.28,.37,.52),flight.z*(1.-night));
  if(night>0.){
   if(px==6.&&py==0.)col=mix(col,vec3(1.,1.,.92),flight.z*night);
   col+=vec3(1.,.98,.9)*flight.z*night*.22*max(0.,1.-length(vec2(px-6.,py))/4.);
  }
  return col;
 }
 vec3 passingFlock(vec3 col,float x,float y){
  float lead=wrapd(x,flock.x)*flock.z;
  if(lead< -99.||lead>6.||abs(y-flock.y)>44.)return col;
  bool migrating=flock.w>5.;
  for(int i=0;i<11;i++){
   float fi=float(i);
   if(fi>=flock.w)break;
   float side=mod(fi,2.)*2.-1.,row=ceil(fi*.5);
   float t=seconds*.62831853+fi*1.71;
   float dx=migrating?row*14.+side*3.+sin(t)*2.:fi*12.+cos(t)*4.;
   float bx=floor(lead+dx+.5);
   if(abs(bx)>3.)continue;
   float offset=migrating?side*row*5.1:sin(fi*17.8)*6.;
   float by=y-floor(flock.y+offset+sin(t)*1.45+.5);
   if(abs(by)>3.)continue;
   // 네 자세 사이에 활공 시간을 둔다. 새마다 박자가 다르다.
   float wing=sin(t*(migrating?15.:24.)+fi*.6);
   float flap=wing>.45?-1.:wing<-.45?1.:0.;
   float spread=migrating?3.:2.;
   bool feather=abs(bx)<.5&&by==0.||abs(bx)==1.&&by==-1.||abs(bx)>=2.&&abs(bx)<=spread&&by==flap;
   if(feather)return mix(col,mix(vec3(.16,.21,.31),vec3(.23,.15,.25),dusk),birds*(.75+.12*side));
  }
  return col;
 }
`;

