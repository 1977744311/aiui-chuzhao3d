// Build the online sampler from measured outputs or pack it as one offline
// HTML file. Only assets from the pinned manifest can enter the sampler.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {createToonPlayer} from '../../../chuzhao3d.js'
import {fitCamera} from '../framing.mjs'
import {createCanvas} from '../platform.mjs'
const [directory,outDir,single]=process.argv.slice(2)
assert.ok(directory&&outDir&&(!single||single==='--offline'),'gallery.mjs <run-dir|--published> <destination> [--offline]')
// A translation or layout change can use the measured, checked-in pairs
// without downloading inputs, modifying evidence or re-running Blender.
const published=directory==='--published'
const docs=resolve(import.meta.dirname,'../../../docs')
const offline=single==='--offline'
const here=import.meta.dirname
const read=path=>readFileSync(path,'utf8')
const parse=file=>JSON.parse(read(file))
const fixtures=parse(join(here,'fixtures.json'))
const metrics=parse(published?join(docs,'data/grains.json'):join(directory,'results.json'))
const assetDir=join(outDir,'data/grains')
const writeData=!offline&&(!published||resolve(outDir)!==docs)
if(writeData)mkdirSync(assetDir,{recursive:true})
else mkdirSync(outDir,{recursive:true})
const hash=b=>createHash('sha256').update(b).digest('hex')
const rows=[],packages=[]
const report=[]
const preview=createCanvas(144,144),context=preview.getContext('2d')
for(const info of fixtures){
  const {id,title,category,author,license,source,phase}=info
  const r=metrics.find(row=>row.id===id)
  assert.equal(r.sha256,info.sha256)
  const pair=readFileSync(published?join(docs,'data/grains',id+'-'+r.pair.sha256.slice(0,12)+'.bin'):join(directory,id,'pair.bin'))
  const {mesh,toon}=JSON.parse(gunzipSync(pair))
  assert.equal(mesh.name,id);assert.equal(toon.name,id)
  assert.equal(toon.slots.length,r.parts)
  const digest=hash(pair)
  const file=id+'-'+digest.slice(0,12)+'.bin'
  const player=createToonPlayer(toon,{width:144,height:144})
  const framing=fitCamera(toon)
  player.draw(context,{clear:true,camera:{yaw:-30,pitch:8,distance:840/framing,zoom:.54*framing}})
  player.dispose()
  const image='data:image/webp;base64,'+preview.toBuffer('image/webp',86).toString('base64')
  if(offline)packages.push('<script id="pair-'+id+'" type="application/octet-stream">'+pair.toString('base64')+'</script>')
  else if(writeData)writeFileSync(join(assetDir,file),pair)
  const path='./data/grains/'+file
  if(published)assert.deepEqual(r.pair,{path,bytes:pair.length,sha256:digest})
  const b=published?r.blender:parse(join(directory,id,'blender.json'))
  assert.equal(b.objects,r.parts);assert.equal(b.actions,r.clips)
  report.push({...r,blender:b,pair:{path,bytes:pair.length,sha256:digest}})
  rows.push({id,framing,title,category,author,license,source,phase,preview:image,path,length:pair.length,
    triangles:r.triangles,parts:r.parts,clips:r.clips,input:r.inputClips,bytes:r.jsBytes,
    repaired:r.repairedSkinVertices,flags:r.warnings,iou:r.independent.iou,worst:r.independent.worst,holes:r.independent.changedHoles,
    motion:r.motion?.iou??null,poseFrames:r.motion?.frames,worstPose:r.motion?.worst,changes:r.motion?.outputChanges,
    scales:r.motion?.clips.map(x=>x.scale),same:r.renamed.equal,frames:r.renamed.frames})
}
// Start with an animated sample that uses the full budget. Rendering and
// conversion use the same settings for every entry.
const first=rows.findIndex(r=>r.clips>0&&r.parts===1024)
if(first>0)rows.unshift(rows.splice(first,1)[0])
const source=path=>join(here,'gallery',path)
const js=await build({entryPoints:[source('app.mjs')],bundle:true,write:false,format:'iife',minify:true,
  legalComments:'inline',charset:'utf8',platform:'browser',target:'es2022'})
const legal=['LICENSE','THIRD_PARTY_NOTICES.txt'].map(f=>read(resolve(here,'../../..',f))).join('\n')
const page=read(source('index.html'))
  .replace('/* NOTICES */',()=>legal.replaceAll('&','&amp;').replaceAll('<','&lt;'))
  .replace('/* STYLE */',()=>read(source('style.css')))
  .replace('/* RECORDS */',()=>JSON.stringify({offline,rows}).replaceAll('<','\\u003c'))
  .replace('<!-- PACKAGES -->',()=>packages.join('\n'))
  .replace('/* SCRIPT */',()=>js.outputFiles[0].text)
  .replace("connect-src 'self'",offline?"connect-src 'none'":"connect-src 'self'")
assert.ok(!/\b(?:src|href)="https?:\/\/.*?\.js"/.test(page))
if(writeData){
  const output=join(outDir,'data','grains.json')
  if(published)copyFileSync(join(docs,'data/grains.json'),output)
  else writeFileSync(output,JSON.stringify(report,null,2)+'\n')
}
writeFileSync(join(outDir,'compare.html'),page)
console.log(rows.length,'samples,',Buffer.byteLength(page),'HTML bytes')
