import { createCanvas } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { createFlight } from '../examples/aiui/models/flight.js'
import { exhibits } from '../examples/web/catalog.js'

const width=576, height=380, model=createFlight()
const poses = [[180,14],[68,-26],[26,14]]
const sheet = createCanvas(width*3,height*2)
const out = sheet.getContext('2d')
for (const [row,visibility] of ['painter','depth'].entries()) {
  const scene = createScene({ width,height,visibility,cy:height*.53 })
  for (const [col,[yaw,pitch]] of poses.entries()) {
    const tile = createCanvas(width,height)
    const ctx = tile.getContext('2d')
    ctx.fillStyle = row ? '#d2edfb' : '#f3efe5'
    ctx.fillRect(0,0,width,height)
    model.draw(ctx,scene,{yaw,pitch,zoom:1.53,time:0})
    out.drawImage(tile,col*width,row*height)
  }
}
writeFileSync(new URL('../docs/occlusion.png',import.meta.url),sheet.toBuffer('image/png'))

// Same pose, lighting, materials and viewport for all three modes in a row.
const gallery = createCanvas(480*3,352*exhibits.length)
const frames = gallery.getContext('2d')
const angles = { plane:[68,-26,'#cde9fa'], fox:[-23,14,'#e4eee6'],
  rover:[56,14,'#e0eafa'], planet:[-18,14,'#18254c'] }
for (const [row,entry] of exhibits.entries()) {
  const model = entry.create()
  const [yaw,pitch,color] = angles[entry.id]
  for (const [column,visibility] of ['painter','contour','depth'].entries()) {
    const tile = createCanvas(480,352)
    const ctx = tile.getContext('2d')
    ctx.fillStyle = color
    ctx.fillRect(0,0,480,352)
    model.draw(ctx,createScene({visibility}),{yaw,pitch,time:0,zoom:1.12,quality:'gloss'})
    frames.drawImage(tile,column*480,row*352)
  }
}
writeFileSync(new URL('../docs/gallery.png',import.meta.url),gallery.toBuffer('image/png'))
