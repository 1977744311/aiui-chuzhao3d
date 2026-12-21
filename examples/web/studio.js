import { createScene, createSpring, clearSceneCache } from '../aiui/chuzhao3d.js'
import { exhibits, repository } from './catalog.js'
import { backdrop } from './sky.js'
import { initLanguage, t } from './language.js'

const el = id => document.getElementById(id)
const canvas = el('view'), ctx = canvas.getContext('2d')
const gallery = el('gallery')
const catalog = exhibits.map(meta=>({ ...meta, color:meta.create(), mono:meta.create(true) }))
let active = catalog[0], background = null, inView = true
const initial = new URL(location.href).searchParams
const visibility = el('visibility')
const quality = el('mode'), targetRate = el('target')
const levels = {full:['完整高光','Full'],balanced:['均衡','Balanced'],economy:['精简','Economy']}
function angleParam(key,lo,hi,fallback) {
  const value = initial.get(key)
  return value?.trim() && Number.isFinite(+value) && +value>=lo && +value<=hi ? +value : fallback
}
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const split = createSpring(0, { stiffness: 155, damping: 22 })
let width, height, scene, last, time = 0, spread = 0
let yaw = -43, pitch = 14, drag = null, playing = !reduce && initial.get('paused')!=='1', target = 0
let frame = null, circle = 0
// Preserve the camera on completed actions, never on each animation frame.
// Offline copies can read a query but must not rewrite a file: URL.
function storeView() {
  if (location.protocol!=='https:' && location.protocol!=='http:') return
  const url = new URL(location.href)
  const values = url.searchParams
  values.set('model',active.id)
  function save(key,value,defaultValue) {
    if (value===defaultValue) values.delete(key)
    else values.set(key,String(value))
  }
  const angle = ((yaw+180)%360+360)%360-180
  save('yaw',Math.round((yaw===180 ? yaw : angle)*100)/100,active.yaw)
  save('pitch',Math.round(pitch*100)/100,active.pitch)
  save('paused',playing ? 0 : 1,0)
  save('visibility',visibility.value,'depth')
  save('quality',quality.value,'gloss')
  save('targetFPS',quality.value==='auto'?targetRate.value:'','')
  url.hash=''
  if (url.href!==location.href) history.replaceState(null,'',url)
}
function refresh() {
  if (frame === null && inView && !document.hidden) frame = requestAnimationFrame(tick)
}
let requestedBackend, requestedRate
function releaseBackground() {
  if (background) { background.width=1; background.height=1; background=null }
}
function resize() {
  const px = Math.min(2,devicePixelRatio || 1)
  const nextWidth = Math.max(1,Math.round(canvas.clientWidth*px))
  const nextHeight = Math.max(1,Math.round(canvas.clientHeight*px))
  const backend = el('backend').value
  const rate = targetRate.value ? Number(targetRate.value) : undefined
  if (scene && width===nextWidth && height===nextHeight && scene.visibility===visibility.value && requestedBackend===backend && requestedRate===rate) return
  scene?.dispose()
  requestedBackend=backend
  requestedRate=rate
  if (width!==nextWidth||height!==nextHeight) {
    width=canvas.width=nextWidth
    height=canvas.height=nextHeight
    releaseBackground()
  }
  scene = createScene({ width,height,cy:height*.52,backend,visibility:visibility.value,targetFPS:rate })
  refresh()
}
function tick(now) {
  frame = null
  if (!scene) return
  const dt = last == null ? 0 : Math.min(.05,(now-last)/1000)
  last = now
  if (playing) time += dt
  if (circle>0) {
    const delta = Math.min(circle,dt*48)
    yaw += delta
    circle -= delta
    if (circle === 0) stopOrbit()
  }
  spread = reduce || !playing ? target : split.step(target,dt)
  if (Math.abs(target-spread)<.0005 && Math.abs(split.velocity)<.01) spread = target
  const mono = el('palette').value === 'mono'
  const fit = 1 + .28*Math.max(0,Math.abs(Math.sin(pitch*Math.PI/180))-.25)
  const zoom = Math.min(width/413,height/(canvas.clientWidth<630?408:active.id==='rover'?355:330)/fit) * (+el('zoom').value/100)
  const orbit = yaw
  const options = {time,yaw:orbit,pitch,zoom,spread,quality:quality.value}
  if (!background) background = backdrop(width,height,active.id,mono)
  ctx.drawImage(background,0,0)
  if (!mono && ['fox','rover'].includes(active.id)) {
    ctx.save()
    ctx.translate(width*.5,height*.52+zoom*112)
    ctx.scale(zoom,zoom*.25)
    const shadow=ctx.createRadialGradient(0,0,0,0,0,122)
    shadow.addColorStop(0,'rgba(37,32,66,.27)')
    shadow.addColorStop(1,'rgba(37,32,66,0)')
    ctx.fillStyle=shadow
    ctx.fillRect(-122,-122,244,244)
    ctx.restore()
  }
  const stats = active[mono ? 'mono' : 'color'].draw(ctx,scene,options)
  if (quality.value==='auto') {
    const state = stats.auto
    const text = state ? t('目标 ','Target ') + state.targetFPS + ' FPS · ' + t(...levels[state.level]) +
      ' · ' + state.simplified + t(' 件已简化',' simplified') : t('当前画布仅支持平涂','Flat shading only on this canvas')
    if (el('qualityState').textContent!==text) el('qualityState').textContent=text
  }
  el('stats').textContent = (stats.backend === 'wasm' ? 'Wasm' : 'JS') + ' · ' + stats.submitted + t(' 个部件',' parts')
  const direction = Math.round(orbit > 180 || orbit < -180 ? ((orbit+180)%360+360)%360-180 : orbit)
  el('angle').textContent = t('俯仰 ','Pitch ') + Math.round(pitch) + '°'
  el('heading').textContent = direction + '°'
  el('yaw').value = direction
  if (playing || circle>0) refresh()
}
function syncPlay() {
  last = null
  if (!playing) split.reset(target)
  playLabel()
  el('play').classList.toggle('paused',!playing)
  refresh()
}
function zoom(value) {
  el('zoom').value = value
  el('ratio').textContent = el('zoom').value + '%'
  refresh()
}
function stopOrbit() {
  circle = 0
  yaw = ((yaw+180)%360+360)%360-180
  orbitLabel()
  el('orbit').setAttribute('aria-pressed','false')
}
el('orbit').onclick = () => {
  if (circle>0) { stopOrbit(); storeView() }
  else {
    circle = 360
    last = null
    orbitLabel()
    el('orbit').setAttribute('aria-pressed','true')
  }
  refresh()
}
function reset() {
  stopOrbit()
  yaw = active.yaw; pitch = active.pitch; time = 0; zoom(100)
}
function orbit(dx,dy) {
  if (circle>0) stopOrbit()
  yaw = (yaw + dx)%360
  pitch = Math.min(80,Math.max(-62,pitch+dy))
  refresh()
}
el('yaw').oninput = e => {
  if (circle>0) stopOrbit()
  yaw = +e.target.value
  refresh()
}
el('yaw').onchange = storeView
el('reset').onclick = () => { reset(); storeView() }
el('play').onclick = () => { if (circle>0) stopOrbit(); playing = !playing; syncPlay(); storeView() }
el('explode').onclick = () => {
  target = 1-target
  el('explode').setAttribute('aria-pressed',String(!!target))
  assemblyLabel()
  if (!playing || reduce) split.reset(target)
  refresh()
}
el('zoom').oninput = e => zoom(e.target.value)
quality.onchange = () => {
  el('adaptive').hidden=quality.value!=='auto'
  scene?.resetQuality()
  refresh()
  storeView()
}
targetRate.onchange = () => { resize(); storeView() }
el('palette').onchange = e => {
  canvas.parentElement.classList.toggle('mono',e.target.value === 'mono')
  releaseBackground()
  refresh()
}
el('backend').onchange = resize
for (const [selector,key] of [[visibility,'visibility'],[quality,'quality'],[targetRate,'targetFPS']]) {
  const value = initial.get(key)
  if ([...selector.options].some(option=>option.value===value)) selector.value=value
}
el('adaptive').hidden=quality.value!=='auto'
visibility.onchange = () => { storeView(); resize() }
canvas.onpointerdown = e => {
  if (!e.isPrimary) return
  canvas.setPointerCapture(e.pointerId)
  drag = e
}
canvas.onlostpointercapture = () => { drag = null; storeView() }
canvas.onpointermove = e => {
  if (drag?.pointerId !== e.pointerId) return
  orbit((e.clientX-drag.clientX)*.45,(e.clientY-drag.clientY)*.34)
  drag = e
}
canvas.addEventListener('wheel',e => {
  e.preventDefault()
  zoom(+el('zoom').value - Math.sign(e.deltaY)*5)
},{passive:false})
canvas.ondblclick = () => { reset(); storeView() }
canvas.onkeyup = e => { if (e.code.startsWith('Arrow') || e.code==='Home') storeView() }
canvas.onkeydown = e => {
  switch (e.code) {
    case 'ArrowLeft': orbit(-6,0); break
    case 'ArrowRight': orbit(6,0); break
    case 'ArrowUp': orbit(0,5); break
    case 'ArrowDown': orbit(0,-5); break
    case 'Space': if (!e.repeat) el('play').click(); break
    case 'Home': reset(); break
    default: return
  }
  e.preventDefault()
}
document.addEventListener('visibilitychange',() => {
  if (frame !== null) cancelAnimationFrame(frame)
  frame = last = null
  refresh()
})

function playLabel() { el('play').textContent = playing ? t('暂停','Pause') : t('播放','Play') }
function orbitLabel() { el('orbit').textContent = circle ? t('停止环绕','Stop') : t('环绕一周','Orbit') }
function assemblyLabel() { el('explode').textContent = target ? t('组装模型','Assemble') : t('拆解模型','Explode') }
function caption(entry) {
  const n=String(catalog.indexOf(entry)+1).padStart(2,'0')
  el('edition').textContent=n+'  /  '+t(entry.english,entry.labelEn).toUpperCase()
  el('title').textContent=t(entry.title,entry.english)
  el('description').textContent=t(entry.caption,entry.captionEn)
  canvas.setAttribute('aria-label',t(entry.title+'三维模型，拖动或用方向键旋转，空格切换播放',
    entry.english+'. Drag or use arrow keys to orbit. Press Space to play or pause.'))
}
function localizeView() {
  caption(active)
  for (const [i,item] of catalog.entries()) {
    const button=gallery.children[i]
    const title=t(item.title,item.english), label=t(item.label,item.labelEn)
    button.setAttribute('aria-label',title+' · '+label)
    button.querySelector('strong').textContent=title
    button.querySelector('span span').textContent=label
  }
  playLabel()
  orbitLabel()
  assemblyLabel()
  el('copy').textContent=t('复制代码','Copy code')
  refresh()
}
function select(entry,writeURL = false) {
  active=entry
  scene?.resetQuality()
  for (const [i,item] of catalog.entries()) {
    gallery.children[i].setAttribute('aria-pressed',String(item===entry))
  }
  caption(entry)
  el('source').href=repository+'/blob/main/'+entry.source
  canvas.parentElement.dataset.model=entry.id
  releaseBackground()
  target=0
  split.reset(0)
  el('explode').setAttribute('aria-pressed','false')
  assemblyLabel()
  reset()
  if (writeURL) storeView()
}

function thumbnails() {
  const thumb = createScene({width:200,height:150})
  for (const item of catalog) {
    const button=document.createElement('button')
    button.className='model'
    button.dataset.model=item.id
    const icon=document.createElement('canvas')
    icon.width=200
    icon.height=150
    icon.setAttribute('aria-hidden','true')
    item.color.draw(icon.getContext('2d'),thumb,{zoom:.58,yaw:item.yaw,pitch:item.pitch,time:0})
    const copy=document.createElement('span')
    const title=document.createElement('strong')
    const label=document.createElement('span')
    copy.append(title,label)
    button.append(icon,copy)
    button.onclick=()=>select(item,true)
    gallery.append(button)
  }
  thumb.dispose()
}

function compare() {
  const wipe=el('wipe')
  const part=catalog[0].color
  for (const [id,visibility] of [['before','painter'],['after','depth']]) {
    const output=el(id)
    const context=output.getContext('2d')
    const {width,height}=output
    context.fillStyle=visibility==='depth'?'#ceebfb':'#f2e3cd'
    context.fillRect(0,0,width,height)
    const world=createScene({width,height,cy:height*.53,visibility})
    part.draw(context,world,{yaw:68,pitch:-26,zoom:2.08,time:0})
    world.dispose()
  }
  wipe.oninput=()=>el('comparison').style.setProperty('--split',wipe.value+'%')
  wipe.oninput()
}
el('copy').onclick=async () => {
  const node=el('sample')
  let ok=false
  try {
    await navigator.clipboard.writeText(node.textContent)
    ok=true
  } catch {
    const range=document.createRange()
    range.selectNodeContents(node)
    const selection=getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    try { ok=document.execCommand('copy') } catch {}
  }
  el('copy').textContent=ok?t('已复制','Copied'):t('已选中，请复制','Selected. Copy now.')
  setTimeout(()=>{el('copy').textContent=t('复制代码','Copy code')},2000)
}
initLanguage(localizeView)
thumbnails()
compare()
select(catalog.find(item=>item.id===initial.get('model')) || catalog[0])
localizeView()
yaw = angleParam('yaw',-180,180,yaw)
pitch = angleParam('pitch',-62,80,pitch)
new ResizeObserver(resize).observe(canvas)
new IntersectionObserver(([entry])=>{
  inView=entry.isIntersecting
  last=null
  if (inView) refresh()
  else if (frame!==null) { cancelAnimationFrame(frame); frame=null }
}).observe(canvas)
resize()
syncPlay()

window.addEventListener('pagehide',()=>{
  if(frame!==null)cancelAnimationFrame(frame)
  frame=last=null
  scene?.dispose()
  scene=null
  clearSceneCache()
  releaseBackground()
})
window.addEventListener('pageshow',()=>{if(!scene)resize()})
