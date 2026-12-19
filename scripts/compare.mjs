import { createCanvas } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { createFlight } from '../examples/aiui/models/flight.js'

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
