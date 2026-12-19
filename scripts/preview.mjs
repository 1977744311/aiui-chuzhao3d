// Render the README loop from the same model and sky as the offline viewer.
import { createCanvas } from '@napi-rs/canvas'
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createFlight } from '../examples/aiui/models/flight.js'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { sky } from '../examples/web/sky.js'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const [w,h] = [1440,800], fps = 20
const plane = createFlight(), scene = createScene({width:w,height:h,cy:h*.53})
const canvas = createCanvas(w,h), ctx = canvas.getContext('2d')
const temp = mkdtempSync(join(tmpdir(),'chuzhao3d-preview-'))
const smooth = x => {
  const v = Math.max(0,Math.min(1,x))
  return v*v*(3-2*v)
}
try {
  mkdirSync('docs',{recursive:true})
  for (let frame=0; frame<4*fps; frame++) {
    const time = frame/fps, phase = time*Math.PI/2
    sky(ctx,w,h)
    const spread = smooth((time-1.25)/.7)*(1-smooth((time-2.65)/.75))
    plane.draw(ctx,scene,{time,yaw:-42-22*Math.sin(phase),pitch:15+5*Math.sin(phase),
      roll:3.5*Math.sin(phase),spread,zoom:2.58})
    writeFileSync(join(temp,'frame-'+frame+'.png'),canvas.toBuffer('image/png'))
  }
  const filters = 'scale=720:400:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle'
  execFileSync('ffmpeg',['-loglevel','error','-y','-framerate',String(fps),'-i',join(temp,'frame-%d.png'),
    '-filter_complex',filters,'-loop','0','docs/cloud-post.gif'])
} finally { rmSync(temp,{recursive:true,force:true}) }
