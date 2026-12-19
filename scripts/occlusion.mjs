// Independent visibility check. Render flat per-part IDs, then trace camera rays
// through the actual transformed model. No depth.js coefficients or scan masks
// are used to compute the expected hit.
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { createFlight } from '../examples/aiui/models/flight.js'
import { createScene, material } from '../examples/aiui/chuzhao3d.js'
import { world } from '../src/geometry.js'
import { makeView, viewport, cross, dot } from '../src/camera.js'

const width = 480, height = 352
const ctx = createCanvas(width,height).getContext('2d')
const model = createFlight()
const sleep = ms => new Promise(r=>setTimeout(r,ms))
const backend = process.argv[2] || 'wasm'
const step = Number(process.argv[3] || 1)
assert.ok(['js','wasm'].includes(backend) && Number.isInteger(step) && step>0 && 360%step===0)
const engines = ['painter','depth'].map(visibility=>createScene({width,height,backend,visibility}))
const parts = []
for (const group of model.models) {
  for (const item of group.items) {
    const i = parts.length+1
    const rgb = [i*179%251,i*103%251,i*59%251]
    const id = '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('')
    item.paint(material({tones:[id,id,id,id],lineWidth:0,shine:false}))
    if (item.surface) item.surface = () => {}
    parts.push({group,item,rgb})
  }
}

function rayData(v) {
  return parts.map(({group,item}) => {
    const { c,F,U,S } = world(group,item)
    const rows = [cross(U,S),cross(S,F),cross(F,U)]
    const det = dot(F,rows[0])
    const origin = [v.C[0]-c[0],v.C[1]-c[1],v.C[2]-c[2]]
    const q = rows.map(r => dot(r,origin)/det)
    const a = rows.map(r => dot(r,v.r)/det/v.focal)
    const b = rows.map(r => -dot(r,v.u)/det/v.focal)
    const d = rows.map(r => dot(r,v.f)/det)
    return {q,a,b,d,k:dot(q,q)-1}
  })
}
function firstHit(info,x,y) {
  let winner = -1, closest = Infinity
  for (let i=0;i<info.length;i++) {
    const {q,a,b,d,k} = info[i]
    const dx = d[0]+a[0]*x+b[0]*y, dy = d[1]+a[1]*x+b[1]*y, dz = d[2]+a[2]*x+b[2]*y
    const A = dx*dx+dy*dy+dz*dz
    const B = 2*(dx*q[0]+dy*q[1]+dz*q[2])
    const disc = B*B-4*A*k
    if (disc<0) continue
    const t = (-B-Math.sqrt(disc))/(2*A)
    if (t>=24 && t<=closest) { winner = i; closest = t }
  }
  return winner
}
function render(scene,settings) {
  ctx.clearRect(0,0,width,height)
  model.draw(ctx,scene,settings)
  return ctx.getImageData(0,0,width,height).data
}

const rows = []
let shown = 0
for (const pitch of [-26,14,52]) {
  const row = {pitch,views:0,interior:0,boundary:0,boundaryMatched:0,boundaryMixed:0,confirmedAliases:0,boundaryOther:0,painterWrong:0,depthWrong:0}
  for (let yaw=0;yaw<360;yaw+=step) {
    const settings = { yaw,pitch,time:0,quality:'flat',zoom:1.12 }
    const [fast,depth] = engines.map(scene => render(scene,settings))
    const v = makeView({target:[0,26,0],distance:630,...settings},viewport({width,height}))
    const ray = rayData(v)
    row.views++
    // Sample a fixed grid, including a probe at the center. Avoid antialiased
    // silhouette pixels: the center and four diagonal neighbors must agree.
    for (let sy=8;sy<height;sy+=12) for (let sx=0;sx<width;sx+=12) {
      const x=sx+.5-v.cx,y=sy+.5-v.cy
      const i=firstHit(ray,x,y)
      if (i<0) continue
      if (firstHit(ray,x-1,y-1)!==i || firstHit(ray,x+1,y-1)!==i ||
          firstHit(ray,x-1,y+1)!==i || firstHit(ray,x+1,y+1)!==i) {
        row.boundary++
        const at = (sy*width+sx)*4
        const color = parts.findIndex(p=>p.rgb.every((k,j)=>k===depth[at+j]))
        if (color===i) row.boundaryMatched++
        else if (color<0 || depth[at+3]!==255) row.boundaryMixed++
        else {
          // Antialiasing can blend two RGB codes into a third, unrelated
          // part's exact ID. Repaint just that candidate bright magenta.
          const candidate = parts[color].item, old = candidate.material
          const pink = '#ff00ff'
          candidate.paint(material({tones:[pink,pink,pink,pink],lineWidth:0,shine:false}))
          const check = render(engines[1],settings)
          candidate.paint(old)
          if (parts[color].rgb.every((k,j)=>k===check[at+j])) {
            row.confirmedAliases++
            row.boundaryMixed++
          } else {
            row.boundaryOther++
            console.error('Contour ID', {yaw,pitch,sx,sy,expected:i,actual:color})
          }
        }
        continue
      }
      const offset = (sy*width+sx)*4
      const match = data => parts[i].rgb.every((k,j)=>data[offset+j]===k)
      row.interior++
      if (!match(fast)) row.painterWrong++
      if (!match(depth)) {
        row.depthWrong++
        if (shown++<6) console.error({yaw,pitch,sx,sy,i,expected:parts[i].rgb,actual:Array.from(depth.slice(offset,offset+4))})
      }
    }
    if (yaw%30===0) await sleep(1)
  }
  rows.push(row)
  console.error('pitch',pitch,row.interior,'interior samples',row.depthWrong,'wrong')
}
console.log(JSON.stringify({ backend,step,width,height,parts:parts.length,rows },null,2))
assert.ok(rows.every(row=>row.interior>0 && row.painterWrong>0 && row.depthWrong===0 && row.boundaryOther===0))
