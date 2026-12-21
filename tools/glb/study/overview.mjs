// A complete contact sheet of the actual runtime geometry, including the
// morph-only control and the less accurate rigs. One camera for all assets.
import {fitCamera} from '../framing.mjs'
import {createCanvas} from '../platform.mjs'
import {createToonPlayer} from '../../../chuzhao3d.js'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const [directory,file]=process.argv.slice(2)
if(!directory||!file)throw new Error('Expected run folder and output image')
const rows=JSON.parse(readFileSync(join(directory,'results.json')))
const cols=5,w=280,h=299,pad=26
const width=w*cols+2*pad,height=Math.ceil(rows.length/cols)*h+132
const board=createCanvas(width,height),ctx=board.getContext('2d')
const side=242,patch=createCanvas(side,side),local=patch.getContext('2d')
ctx.fillStyle='#f7f6ef';ctx.fillRect(0,0,width,height)
ctx.textBaseline='middle';ctx.font='bold 33px sans-serif';ctx.fillStyle='#142f43'
ctx.fillText('Chuzhao3D',pad+7,46)
ctx.font='bold 18px monospace';ctx.textAlign='right';ctx.fillStyle='#0d635e'
ctx.fillText('GLB    /    '+rows.length+' MODELS    /    1,024 ELLIPSOIDS MAX',width-pad-8,46)
for(const [i,r] of rows.entries()){
  const x=pad+w*(i%cols)+7,y=85+Math.floor(i/cols)*h
  const t=JSON.parse(readFileSync(join(directory,r.id,'toon.json')))
  const play=createToonPlayer(t,{width:side,height:side})
  const k=fitCamera(t)
  play.draw(local,{camera:{yaw:-32,pitch:9,distance:840/k,zoom:.90*k},clear:true})
  play.dispose()
  const bg=ctx.createRadialGradient(x+w*.47,y+125,2,x+w*.5,y+132,196)
  bg.addColorStop(0,'#385b69');bg.addColorStop(1,'#102b42')
  ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(x,y,w-14,side,14);ctx.fill()
  ctx.drawImage(patch,x+(w-14-side)/2,y)
  ctx.textAlign='left';ctx.font='bold 17px sans-serif';ctx.fillStyle='#173348'
  ctx.fillText(r.id,x+1,y+side+22,w-75)
  ctx.textAlign='right';ctx.font='bold 16px monospace';ctx.fillStyle='#0c605a'
  ctx.fillText(String(r.parts),x+w-15,y+side+22)
}
ctx.textAlign='left';ctx.font='14px sans-serif';ctx.fillStyle='#516877'
ctx.fillText('Converted models   /   Attribution and source licenses   ·   github.com/1977744311/aiui-chuzhao3d/blob/main/docs/credits.md',pad+7,height-27)
writeFileSync(file,board.toBuffer('image/webp',93))
