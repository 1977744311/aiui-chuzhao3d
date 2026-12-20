import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'
import {validateBytes} from 'gltf-validator'
import {openGLB} from '../input.mjs'
import {convert} from '../convert.mjs'
import {pack} from '../mesh/pack.mjs'
import {exportToon} from '../toon/export.mjs'
import {renameGLB} from './rename.mjs'
import {frames,shapeHash} from './frames.mjs'

const [file,dest,pass]=process.argv.slice(2)
if(!file||!dest||!['original','renamed'].includes(pass))throw new Error('Run study/run.mjs')
const output=(key,value)=>writeFileSync(join(dest,key),value,{flag:'wx'})
const json=(key,x)=>output(key,JSON.stringify(x)+'\n')
const settings={toon:true,parts:1024,detail:'auto',surfaceSize:320,mode:'depth',resolution:72}
const renamed=pass==='renamed'
if(!renamed)mkdirSync(dest)
const path=renamed?join(dest,'anonymous.glb'):file
let changed
if(renamed){
  const patched=renameGLB(readFileSync(file))
  output('anonymous.glb',patched.bytes)
  changed=patched.renamed
}
const opened=await openGLB(path)
if(renamed)rmSync(path)
const {report:r,toon:t,comparison,validation}=await convert(path,settings,undefined,opened)
if(!renamed)output('validation.png',validation.toBuffer('image/png'))
comparison.width=comparison.height=validation.width=validation.height=1
const shape=shapeHash(t)
if(renamed){
  const scales=JSON.parse(readFileSync(join(dest,'metrics.json'))).motion?.clips.map(c=>c.scale)
  const {sums}=frames(t,null,scales)
  json('renamed.json',{changed,sums,shape})
}else{
  json('report.json',r)
  json('toon.json',t)
  const original=await validateBytes(readFileSync(file),{writeTimestamp:false,maxIssues:100000})
  const inputValidation={errors:original.issues.numErrors,warnings:original.issues.numWarnings,
    codes:[...new Set(original.issues.messages.filter(m=>m.severity<2).map(m=>m.code))]}
  const stats={warnings:[]}
  const mesh=await pack(opened,stats,{playerTexture:1024,recover:true})
  mesh.size=210/r.source.unitsPerMetre
  mesh.center=r.source.sourceCenter
  const {sums,motion}=frames(t,mesh)
  json('original.json',{sums,shape})
  output('pair.bin',gzipSync(JSON.stringify({mesh,toon:t}),{level:6}))
  const {bytes,info}=await exportToon(t,{style:'grain'})
  const {issues,validatorVersion}=await validateBytes(bytes,{writeTimestamp:false,maxIssues:100000})
  output('ellipsoids.glb',bytes)
  if(issues.numErrors+issues.numWarnings>0)json('issues.json',issues)
  const {triangles,components,vertices,sha256,repairedSkinVertices}=r.source
  json('metrics.json',{sha256,triangles,vertices,components,settings,repairedSkinVertices,inputValidation,parts:r.parts,chosen:r.chosen,
    inputClips:r.toon.inputClips,clips:t.clips.length,painted:r.toon.paintedParts,jsBytes:r.toon.jsBytes,
    warnings:r.warnings,referenceWarnings:stats.warnings,reviewReasons:r.reviewReasons,independent:r.independent,
    motion,exported:{...info,validatorVersion,errors:issues.numErrors,warnings:issues.numWarnings}})
}
