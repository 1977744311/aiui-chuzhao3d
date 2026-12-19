import { createScene, createSpring } from '../aiui/chuzhao3d.js'
import { createFlight } from '../aiui/models/flight.js'
import { sky } from './sky.js'

const el = id => document.getElementById(id)
const canvas = el('view'), ctx = canvas.getContext('2d')
const plane = { color: createFlight(), mono: createFlight(true) }
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const split = createSpring(0, { stiffness: 155, damping: 22 })
let width, height, scene, last, time = 0, spread = 0
let yaw = -43, pitch = 14, drag = null, playing = !reduce, target = 0
let frame = null, circle = 0
function refresh() {
  if (frame === null && !document.hidden) frame = requestAnimationFrame(tick)
}
function resize() {
  const px = Math.min(2,devicePixelRatio || 1)
  width = canvas.width = Math.max(1,Math.round(canvas.clientWidth*px))
  height = canvas.height = Math.max(1,Math.round(canvas.clientHeight*px))
  scene = createScene({ width,height,cy:height*.53,backend:el('backend').value, visibility:el('visibility').value })
  refresh()
}
function tick(now) {
  frame = null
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
  const zoom = Math.min(width/413,height/(canvas.clientWidth<630?408:330)/fit) * (+el('zoom').value/100)
  const orbit = yaw
  const options = {time,yaw:orbit,pitch,zoom,spread,quality:el('mode').value}
  sky(ctx,width,height,mono)
  const stats = plane[mono ? 'mono' : 'color'].draw(ctx,scene,options)
  el('stats').textContent = (stats.backend === 'wasm' ? 'Wasm' : 'JS') + ' · ' + stats.submitted + ' 个部件'
  const direction = Math.round(orbit > 180 || orbit < -180 ? ((orbit+180)%360+360)%360-180 : orbit)
  el('angle').textContent = '俯仰 ' + Math.round(pitch) + '°'
  el('heading').textContent = direction + '°'
  el('yaw').value = direction
  if (playing || circle>0) refresh()
}
function syncPlay() {
  last = null
  if (!playing) split.reset(target)
  el('play').textContent = playing ? '暂停' : '播放'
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
  el('orbit').textContent = '环绕一周'
  el('orbit').setAttribute('aria-pressed','false')
}
el('orbit').onclick = () => {
  if (circle>0) stopOrbit()
  else {
    circle = 360
    last = null
    el('orbit').textContent = '停止环绕'
    el('orbit').setAttribute('aria-pressed','true')
  }
  refresh()
}
function reset() {
  stopOrbit()
  yaw = -43; pitch = 14; time = 0; zoom(100)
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
el('reset').onclick = reset
el('play').onclick = () => { if (circle>0) stopOrbit(); playing = !playing; syncPlay() }
el('explode').onclick = () => {
  target = 1-target
  el('explode').setAttribute('aria-pressed',String(!!target))
  el('explode').textContent = target ? '组装模型' : '拆解模型'
  if (!playing || reduce) split.reset(target)
  refresh()
}
el('zoom').oninput = e => zoom(e.target.value)
el('mode').onchange = refresh
el('palette').onchange = e => {
  canvas.parentElement.classList.toggle('mono',e.target.value === 'mono')
  refresh()
}
el('backend').onchange = resize
el('visibility').onchange = resize
canvas.onpointerdown = e => {
  if (!e.isPrimary) return
  canvas.setPointerCapture(e.pointerId)
  drag = e
}
canvas.onlostpointercapture = () => { drag = null }
canvas.onpointermove = e => {
  if (drag?.pointerId !== e.pointerId) return
  orbit((e.clientX-drag.clientX)*.45,(e.clientY-drag.clientY)*.34)
  drag = e
}
canvas.addEventListener('wheel',e => {
  e.preventDefault()
  zoom(+el('zoom').value - Math.sign(e.deltaY)*5)
},{passive:false})
canvas.ondblclick = reset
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
new ResizeObserver(resize).observe(canvas)
resize()
syncPlay()
