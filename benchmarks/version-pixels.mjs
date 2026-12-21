import {Path2D,createCanvas} from '@napi-rs/canvas'
import {setImmediate as next} from 'node:timers/promises'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
globalThis.Path2D=Path2D
const cases=[]
// Supply a checkout of the v0.6.0 tag. Only load trusted local code.
if (!process.argv[2]) throw new Error('Pass a path to the v0.6.0 checkout')
const before=pathToFileURL(resolve(process.argv[2])+'/')
const after=new URL('../',import.meta.url)
const moduleName='examples/aiui/chuzhao3d.js'
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
assert.equal(sha(new URL(moduleName,before)),'04ef998ac240fdf270272232c44c31ab0330403fa4e6c7bc592aea691d83187e')
for (const root of [before, after]) {
 const path=new URL(moduleName,root)
 assert.equal(sha(path),sha(new URL('chuzhao3d.js',root)))
 const {createScene}=await import(path)
 const {exhibits}=await import(new URL('examples/web/catalog.js',root))
 cases.push({createScene,exhibits})
}
const W=480,H=352
const results=[]
const make=()=>createCanvas(W,H).getContext('2d')
function draw(ctx,model,scene,opts) {
 ctx.clearRect(0,0,W,H)
 const info=model.draw(ctx,scene,opts)
 assert.equal(info.backend,scene.backend);assert.equal(info.fallback,null)
 const b=ctx.getImageData(0,0,W,H).data
 return Buffer.from(b.buffer,b.byteOffset,b.byteLength)
}
function diff(a,b) {
 if(a.equals(b))return {any:0,gt:0,peak:0}
 let any=0,gt=0,peak=0
 for(let i=0;i<a.length;i+=4){
  let d=0
  for(let j=i;j<i+4;j++)d=Math.max(d,Math.abs(a[j]-b[j]))
  if(d>0)any++
  if(d>24)gt++
  if(d>peak)peak=d
 }
 return {any,gt,peak}
}
let rss=0
async function rest(){
 await next()
 if(global.gc)global.gc()
 rss=Math.max(rss,process.memoryUsage().rss)
}
for(const backend of ['wasm','js'])for(const visibility of ['depth','contour','painter']){
 const both=cases.map(lib=>({scene:lib.createScene({backend,visibility,materialCache:false}),ctx:make()}))
 let n=0
 for(let m=0;m<4;m++){
  const pairs=cases.map(lib=>[lib.exhibits[m].create(false),lib.exhibits[m].create(true)])
  for(let i=0;i<48;i++){
   const opt={yaw:i*7.5-180,pitch:30*Math.cos(i*.34),zoom:1.12,spread:(i%7)/6,roll:i%9*2,time:i/12,quality:i%2?'gloss':'flat'}
   const [a,b]=both.map(({scene,ctx},j)=>draw(ctx,pairs[j][(i>>1)%2],scene,opt))
   assert(a.equals(b),[backend,visibility,m,i,JSON.stringify(diff(a,b))].join(' '))
   if(++n%12===0)await rest()
  }
 }
 results.push({backend,visibility,matrix:'noAtlas',n})
 console.error('exact',backend,visibility,n)
 for(const {scene} of both)scene.dispose()
}
const banks=[]
let current
globalThis.Canvas=class {
 constructor(w,h){
  const canvas=createCanvas(w,h)
  canvas.getContext('2d').flush=()=>{}
  return canvas
 }
}
globalThis.createImageBitmap=async canvas=>{
 const b=createCanvas(canvas.width,canvas.height)
 b.getContext('2d').drawImage(canvas,0,0)
 const log=banks[current]
 log.total++
 log.live++
 log.peak=Math.max(log.peak,log.live)
 let closed=false
 b.close=()=>{assert(!closed);closed=true;log.live--}
 return b
}
for(const visibility of ['depth','contour','painter']){
 const both=cases.map((lib,j)=>{
  banks[j]={total:0,live:0,peak:0}
  return {scene:lib.createScene({visibility,backend:'wasm'}),ctx:make()}
 })
 for(const mono of [true,false])for(const m of [0,1,2,3]){
  let frames=0,any=0,maxgt=0,gt=0,peak=0
  const models=cases.map(lib=>lib.exhibits[m].create(mono))
  for(let i=0;i<60;i++){
   const opts={yaw:i*6-45,pitch:14,zoom:1.12,time:i/30,quality:'gloss'}
   const [a,b]=both.map(({scene,ctx},j)=>{current=j;return draw(ctx,models[j],scene,opts)})
   const d=diff(a,b)
   any+=d.any;gt+=d.gt;peak=Math.max(peak,d.peak);maxgt=Math.max(maxgt,d.gt)
   if(d.any)frames++
   await Promise.resolve()
   if(i%10===9)await rest()
  }
  results.push({backend:'wasm',visibility,m,mono,matrix:'withAtlas',frames,any,maxgt,gt,peak,n:60})
 }
 for(const {scene} of both)scene.dispose()
 console.error('two palette passes',visibility, JSON.stringify(banks))
 assert(banks.every((b,i)=>b.live===0 && b.peak<=(i?23:8)))
}
console.log(JSON.stringify(results,null,1))
console.error('Peak RSS sampled (MiB)',Math.round(rss/1048576))
