// 테라스의 하늘빛 · 밝기(시각 · 날씨 · 달). 풍경 그림은 terraceView.ts 가 그린다(실제 서교동의 방위).
const {round:R,floor:F,abs:A,min:mn,max:mx}=Math,cl=(a,b=0,d=1)=>mn(d,mx(b,a))
function mix(a,b,t){
 t=cl(t);const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16)
 const lerp=n=>R(((x>>n)&255)*(1-t)+((y>>n)&255)*t)
 return '#'+(0x1000000+lerp(16)*65536+lerp(8)*256+lerp(0)).toString(16).slice(1)
}
const palette=[
 // 상공, 하늘 중간, 지평선, 구름, 그늘, 원경, 햇빛
 ['#151937','#323766','#686391','#7379ab','#393f6a','#424a78','#fff1c0'],
 ['#51487f','#c788aa','#ffd2a0','#f7adc0','#8e6793','#947897','#ffe9af'],
 ['#60a5cf','#99d1e8','#f6edd1','#fff9e8','#bbcee0','#9cbccb','#fff6ce'],
 ['#5f68ac','#ed8c8a','#ffda88','#ffbb98','#ad6680','#b47982','#ffba68'],
 ['#363764','#70558d','#f69d8d','#ad7ca0','#574c78','#705879','#ffb885']
]
export function districtLight(minutes,w,month){
 const m=F(minutes)
 const rise=[463,438,402,355,322,312,326,350,376,404,434,458][month]
 const set=[1055,1092,1123,1153,1181,1196,1192,1164,1121,1076,1044,1036][month]
 const stops=[[0,0,1],[rise-55,0,1],[rise,1,.36],[rise+92,2,0],[set-100,2,0],[set-12,3,.18],[set+30,4,.62],[set+80,0,1],[1440,0,1]]
 let i=1;while(stops[i][0]<m&&i<stops.length-1)i++
 const a=stops[i-1],b=stops[i],q=cl((m-a[0])/(b[0]-a[0])),f=q*q*(3-2*q)
 // 새 날씨 넷은 옛 날씨 하나를 바탕으로 한다(뇌우 → 비, 안개 → 흐림, 꽃비 · 낙엽 → 맑음). 옛 앱은 그 바탕으로 본다(terraceWeather.ts).
 const thunder=w==='storm',fog=w==='fog'?1:0,fall=w==='petal'?1:w==='leaf'?2:0
 const n=a[2]+(b[2]-a[2])*f,wet=w==='rain'||thunder,snow=w==='snow',cloud=w==='cloud'||fog>0,over=thunder?.95:wet?.88:snow?.73:fog?.78:cloud?.67:0
 const tone=palette[a[1]].map((v,k)=>mix(v,palette[b[1]][k],f))
 const storm=['#6a829f','#a0b4c7','#c9d0d8','#d4dce4','#889bae','#8899ab','#dde0db']
 let sky=tone.map((v,k)=>mix(v,mix(storm[k],['#171c35','#353d5a','#525e7e','#77819b','#384060','#47516c','#ffd192'][k],n),over))
 // 뇌우: 먹구름처럼 한 단 어둡다. 안개: 낮에는 젖빛 흰색, 밤에는 불빛을 머금은 잿빛 남색으로 하늘과 먼 것이 하나가 된다.
 if(thunder)sky=sky.map((v,k)=>k===6?v:mix(v,'#2c3442',.34*(1-n*.5)))
 if(fog)sky=sky.map((v,k)=>k===6?v:mix(v,mix('#d3d6d8','#3d4256',n),[.5,.62,.72,.6,.55,.75][k]))
 const dusk=mx(0,1-A(m-set+12)/93,1-A(m-rise)/75)*(1-over)
 const phase=m<rise-50?'밤':m<rise+65?'새벽':m<690?'아침':m<set-70?'낮':m<set+42?'노을':'밤'
 const l=cl(n*1.6+dusk*.42+over*.3)
 function tint(base,amb=.62){
  const day=mix(mix(base,'#f38656',dusk*.32),'#646e91',over*.38)
  return mix(day,'#21254c',n*amb)
 }
 return {rise,set,m,n,wet,snow,cloud,over,dusk,phase,sky,l,tint,storm:thunder,fog,fall}
}

