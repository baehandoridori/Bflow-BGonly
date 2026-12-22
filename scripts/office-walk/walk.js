import { OfficeStage } from '../../src/features/office/render/OfficeStage.ts'
import { OfficeDecoStore } from '../../src/features/office/domain/officeDecoStore.ts'
import { sanitizeOfficeDeco } from '../../src/features/office/domain/officeDeco.ts'
import { OfficeDeskStore } from '../../src/features/office/domain/officeDeskStore.ts'
import { OfficeArtStore, officeArtLibraryFromSaved } from '../../src/features/office/domain/officeArtStore.ts'
import { setOfficeRenderSettings } from '../../src/features/office/render/officeRenderSettings.ts'
import { setTerraceQuality } from '../../src/features/office/render/terraceQualitySetting.ts'
import { changeWeather, readWeather, subscribeWeather, terraceLight } from '../../src/features/office/render/terraceWeather.ts'

const byId = id => document.getElementById(id)
const host = byId('stage'), rail = byId('rail'), hud = byId('hud'), panel = byId('settings')
const snapshot = JSON.parse(byId('local').textContent)
const { layout, mySeat, myDesk } = snapshot.office
const lensButtons = document.querySelectorAll('[data-lens]')
const timeSlider = byId('range')
const focusView = () => (rail.hidden ? host : rail).focus({preventScroll:true})
let stage, offWeather, drag, outdoor = false, lens = 0, yaw = 0, zoom = 0
let failed = false, starting = false, noticeTimer
function notice(message) {
  const messageBox = byId('notice')
  messageBox.textContent = message
  messageBox.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { messageBox.hidden = true }, 3500)
}

function environment(open) {
  panel.hidden = !open
  byId('env').setAttribute('aria-expanded',String(open))
  if (stage && !hud.hidden) refreshTime()
  focusView()
}
function menus(show) {
  environment(false)
  hud.hidden = !show
  byId('show').hidden = show
}
function refreshTime() {
  const {minutes, live, weather, mode} = readWeather()
  const n = v => String(v).padStart(2,'0')
  const clock = n(Math.floor(minutes/60))+':'+n(minutes%60)
  byId('clock').textContent = clock
  timeSlider.value = String(minutes)
  timeSlider.setAttribute('aria-valuetext',clock)
  byId('live').setAttribute('aria-pressed',String(live))
  byId('weather').value = mode
  const name = Array.from(byId('weather').options).find(item => item.value === weather).textContent
  byId('env').textContent = '시간·날씨　'+clock+'  '+name+(panel.hidden?' ▾':' ▴')
}
byId('env').onclick = () => environment(panel.hidden)
byId('hide').onclick = () => menus(false)
byId('show').onclick = () => menus(true)
byId('live').onclick = () => { changeWeather({live:true}); focusView() }
timeSlider.oninput = () => changeWeather({minutes:Number(timeSlider.value),live:false})
timeSlider.onchange = focusView
for (const button of document.querySelectorAll('[data-time]')) {
  button.onclick = () => {
    const preset = button.dataset.time
    const {rise,set} = terraceLight(720,readWeather().weather)
    const minutes = preset==='dawn' ? Math.floor(rise/5)*5 : preset==='dusk' ? Math.round((set-12)/5)*5 : Number(preset)
    changeWeather({live:false,minutes})
    focusView()
  }
}
byId('weather').onchange = () => { changeWeather({mode:byId('weather').value}); focusView() }
byId('quality').onchange = () => { setTerraceQuality(byId('quality').value); focusView() }
byId('light').onchange = () => { stage.setLightFx(byId('light').checked); focusView() }
byId('focus').onchange = () => { setOfficeRenderSettings({focus:byId('focus').checked}); focusView() }
for (const view of [host,rail]) view.addEventListener('pointerdown', () => {
  if (!panel.hidden) environment(false)
  else focusView()
}, true)

function viewFor(terrace) {
  return {turn:2, near:terrace && innerHeight<880 ? -1 : 0, tilt:terrace ? 38 : 50, fov:26}
}
function reset() { stage.photoSet(viewFor(outdoor)); focusView() }
byId('home').onclick = reset
byId('turn').onclick = () => { stage.setViewTurn((stage.photoView().turn+1)%4); focusView() }
byId('sky').onclick = () => { stage.photoSet({turn:2,near:-2,tilt:30,fov:26}); focusView() }
byId('top').onclick = () => { stage.photoSet({turn:2,near:-4,tilt:80,fov:26}); focusView() }

function aim(a,z) {
  yaw = Math.min(1,Math.max(-1,a))
  zoom = Math.min(1,Math.max(0,z))
  stage.lookout(yaw,zoom,lens===3,lens===3 ? 0 : lens)
}
function setLens(i) {
  lens=i
  drag=null
  aim(0,0)
  for (const button of lensButtons) button.setAttribute('aria-pressed',String(Number(button.dataset.lens)===i))
  focusView()
}
function look(on) {
  if (on && !outdoor) return
  byId('walk').hidden = byId('move').hidden = on
  byId('look').hidden = rail.hidden = byId('lens').hidden = !on
  byId('prompt').hidden = on || !byId('prompt').textContent
  if (on) setLens(0)
  else { drag=null; stage.lookout(null); focusView() }
}
byId('enter').onclick = () => look(true)
byId('exit').onclick = () => look(false)
for (const b of lensButtons) b.onclick = () => setLens(Number(b.dataset.lens))
rail.onpointerdown = e => { drag={x:e.clientX,yaw}; rail.setPointerCapture(e.pointerId) }
rail.onpointermove = e => { if(drag) aim(drag.yaw+(drag.x-e.clientX)/rail.clientWidth*(1.8-.8*zoom),zoom) }
rail.onpointerup = rail.onpointercancel = rail.onlostpointercapture = () => { drag=null }
rail.onwheel = e => { e.preventDefault(); aim(yaw,zoom-Math.sign(e.deltaY)*.1) }
document.addEventListener('keydown',e => {
  if (!stage || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
  if (e.code==='KeyH' && !e.repeat) menus(hud.hidden)
  else if (e.key==='Escape' && !panel.hidden) environment(false)
  else if (e.key==='Escape' && !rail.hidden) look(false)
  else if (e.key==='Escape' && hud.hidden) menus(true)
  else if (!rail.hidden && !['INPUT','SELECT'].includes(e.target.tagName)) {
    switch (e.key) {
      case 'Home': aim(0,0); break
      case 'ArrowLeft': aim(yaw-.1,zoom); break
      case 'ArrowRight': aim(yaw+.1,zoom); break
      case 'ArrowDown': aim(yaw,zoom-.1); break
      case 'ArrowUp': aim(yaw,zoom+.1); break
      default: return
    }
  } else return
  e.preventDefault()
  e.stopPropagation()
})

function close() {
  clearTimeout(noticeTimer)
  offWeather?.()
  offWeather=undefined
  const old=stage
  stage=undefined
  old?.dispose()
}
function problem() {
  failed=true
  close()
  rail.hidden=hud.hidden=byId('show').hidden=true
  byId('start').hidden=false
  byId('status').textContent='사무실을 그리지 못했습니다. 파일을 Chrome 또는 Edge에서 다시 열어 주세요.'
}
function room(index) {
  const current=layout.rooms[index]
  if (!current) return
  const previous=outdoor
  outdoor=current.kind==='terrace'
  byId('room').textContent=current.name
  byId('enter').hidden=byId('sky').hidden=!outdoor
  // 유리문을 넘을 때만 기울기를 살짝 바꾼다. 직접 돌린 방향과 줌은 그대로 둔다.
  if (stage && previous!==outdoor && stage.photoView().tilt===viewFor(previous).tilt) {
    stage.setViewAngle({...stage.photoView(),tilt:viewFor(outdoor).tilt})
  }
}
function start(terrace) {
  if (starting || stage) return
  starting=true
  byId('starts').hidden=true
  byId('status').hidden=false
  byId('status').textContent='사무실을 준비하고 있어요…'
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try {
      outdoor=terrace
      const view=viewFor(outdoor)
      const enterAt=terrace ? snapshot.outdoor : snapshot.indoor
      const deco=new OfficeDecoStore({initial:sanitizeOfficeDeco({layout,mySeat}),canEdit:false})
      const art=new OfficeArtStore({initial:officeArtLibraryFromSaved(snapshot.art),writable:false})
      const desk=new OfficeDeskStore({initial:myDesk})
      setOfficeRenderSettings({street:true,depth:true,optimized:true,focus:false})
      changeWeather({enabled:true,live:false,minutes:840,mode:'sun'})
      offWeather=subscribeWeather(refreshTime)
      refreshTime()
      stage=new OfficeStage(host,{
        deco,art,desk,enterAt,viewTurn:view.turn,viewAngle:view,viewNear:view.near,
        reduceMotion:false,terracePreview:true,plays:false,onViewReset:reset,onRoom:room,
        onContextLost:problem, onNotice:notice,
        onLights:state => { byId('light').checked=state.fx },
        onPrompt:text => { byId('prompt').hidden=!text || !rail.hidden; byId('prompt').textContent=text }
      })
      if (failed) { close(); return }
      stage.setLightFx(true)
      requestAnimationFrame(() => {
        if (!stage) return
        byId('start').hidden=true
        hud.hidden=false
        focusView()
      })
    } catch (error) { problem(); console.error(error) }
  }))
}
byId('inside').onclick=()=>start(false)
byId('outside').onclick=()=>start(true)
byId('stop').onclick=()=>{ close(); location.reload() }
addEventListener('pagehide',e=>{ if(!e.persisted) close() })
