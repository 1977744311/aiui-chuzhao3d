// Keep disposed handles reachable so retained pose, atlas or frame buffers
// remain visible. Run this in a fresh process with --expose-gc.
import {readFileSync} from 'node:fs'
import {createCanvas} from '@napi-rs/canvas'
import {createToonPlayer} from '../chuzhao3d.js'
import {setImmediate as next} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const [source,count='60']=process.argv.slice(2),repeat=Number(count)
assert.ok(globalThis.gc&&source&&Number.isInteger(repeat)&&repeat>=10)
const bytes=readFileSync(source),asset=JSON.parse(bytes)
const canvas=createCanvas(480,352),ctx=canvas.getContext('2d')
const handles=[],samples=[]
let workspaceBytes
function cycle(){
  const player=createToonPlayer(asset,{backend:'wasm'})
  workspaceBytes=player.workspaceBytes
  assert.ok(workspaceBytes>0)
  for(let i=0;i<6;i++){
    const clip=asset.clips.length?i%asset.clips.length:-1
    const stats=player.draw(ctx,{clip,time:i*.125,clear:true,camera:{yaw:i*60,distance:840,zoom:1.25}})
    assert.equal(stats.backend,'wasm')
    assert.ok(stats.drawn>0)
  }
  player.dispose()
  assert.equal(player.workspaceBytes,0)
  handles.push(player)
}
async function sample(round){
  for(let i=0;i<4;i++){await next();globalThis.gc()}
  const {heapUsed,external,arrayBuffers,rss}=process.memoryUsage()
  samples.push({round,heapUsed,external,arrayBuffers,rss})
}
cycle()
await sample(0)
for(let i=1;i<=repeat;i++){
  cycle()
  if(i%5===0||i===repeat)await sample(i)
}
assert.equal(handles.filter(p=>p.disposed).length,repeat+1)
const delta=Object.fromEntries(['heapUsed','external','arrayBuffers','rss'].map(k=>[k,samples.at(-1)[k]-samples[0][k]]))
console.log(JSON.stringify({node:process.version,arch:process.arch,sha256:createHash('sha256').update(bytes).digest('hex'),
  repeat,workspaceBytes,framesPerCycle:6,samples,delta},null,2))
