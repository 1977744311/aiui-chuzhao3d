import test from 'node:test'
import {strict as assert} from 'node:assert'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {validateBytes} from 'gltf-validator'
import {Document,NodeIO} from '@gltf-transform/core'
import {KHRDracoMeshCompression} from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import {compile} from '../../../skills/aiui-chuzhao3d/scripts/project.mjs'
import {createAssembly} from '../../../chuzhao3d.js'
import {readGLB} from '../input.mjs'
import {adapt} from '../adapt.mjs'
import {convert} from '../convert.mjs'
import {exportGLB} from '../export.mjs'

const path=s=>fileURLToPath(new URL('../'+s,import.meta.url))
const demo=path('samples/dive.glb'), hub=path('samples/hub.glb')
const folder=fn=>async()=>{
  const root=mkdtempSync(join(tmpdir(),'cz-asset-'))
  try{await fn(root)}finally{rmSync(root,{recursive:true,force:true})}
}
function cli(args){
  const result=spawnSync(process.execPath,[path('cli.mjs'),...args],{encoding:'utf8'})
  return {code:result.status,out:result.stdout,err:result.stderr}
}
async function validation(bytes) {
  const {issues}=await validateBytes(bytes,{writeTimestamp:false})
  assert.equal(issues.numErrors,0,JSON.stringify(issues.messages.slice(0,3)))
  assert.equal(issues.numWarnings,0)
}

test('ordinary Blender asset, static reconstruction and holdout views',folder(async dir=>{
  const input=await readGLB(demo)
  assert.ok(input.info.components>20 && input.info.triangles>5000)
  assert.equal(input.info.texturedPrimitives,0)
  const {report,asset,source,glb,comparison,validation:check}=await convert(demo,{parts:96})
  assert.ok(report.groups<=8 && report.parts<=96 && report.parts>input.info.components)
  assert.ok(report.warnings.includes('GROUPS_MERGED'))
  assert.ok(report.sources.some(s=>s.outputParts.length>=2&&s.method==='approximation'))
  assert.ok(report.independent.iou>.94)
  const fitting=report.training.rows.map(r=>[r.yaw,r.pitch])
  assert.ok(report.independent.rows.every(r=>!fitting.some(([y,p])=>r.yaw===y&&r.pitch===p)))
  assert.equal(report.replay.length,3)
  assert.ok(report.replay.every(r=>r.submitted===report.parts&&r.views===4&&r.backend==='wasm'))
  assert.ok(comparison.height>check.height)
  assert.equal(compile(asset).assembly.snapshot().length,report.parts)
  assert.deepEqual(compile(source).asset,asset)
  assert.ok(source.groups.some(group=>group.parts.some(p=>p.overlapGroup)))
  await validation(glb)
  const out=join(dir,'result.glb')
  writeFileSync(out,glb)
  const next=await readGLB(out)
  assert.equal(next.info.components,report.parts)
  assert.ok(Math.abs(next.info.unitsPerMetre/input.info.unitsPerMetre-1)<.12)
}))

test('six real openings and a cylinder are not reduced to two balls',async()=>{
  const src=await readGLB(hub)
  assert.equal(src.info.components,2)
  const fit=adapt(src,{parts:80})
  assert.ok(fit.stats.every(s=>s.method!=='ellipsoid'))
  const {report}=await convert(hub,{parts:80})
  const top=report.training.rows.find(r=>r.name==='ABOVE')
  assert.equal(top.sourceHoles,6)
  assert.equal(top.outputHoles,6)
  if(report.training.changedHoles||report.independent.changedHoles)assert.ok(report.reviewReasons.includes('PROJECTED_HOLES_CHANGED'))
  assert.ok(report.independent.iou>.85)
})

test('budget and invalid input are explicit, without accidental overwrites',folder(async dir=>{
  const bad=join(dir,'bad.glb')
  writeFileSync(bad,'not-a-model')
  await assert.rejects(readGLB(bad),/GLB/)
  const src=await readGLB(demo)
  assert.throws(()=>adapt(src,{parts:1025}))
  assert.throws(()=>adapt(src,{parts:0}))
  assert.throws(()=>adapt(src,{resolution:9}))
  assert.throws(()=>adapt(src,{mode:'__proto__'}))
  await assert.rejects(readGLB(demo,{nodes:['__missing__']}),/Unknown mesh node/)
  const single=await readGLB(demo,{nodes:['Hull']})
  assert.equal(single.parts.length,1)
  const out=join(dir,'small')
  const strict=cli(['import',demo,out,'--strict','--parts','3'])
  assert.equal(strict.code,1,strict.err)
  const result=JSON.parse(strict.out)
  assert.ok(result.reviewReasons.includes('COMPONENT_BUDGET'))
  assert.ok(result.parts<=3)
  assert.ok(existsSync(join(out,'validation.png')))
  const original=readFileSync(join(out,'asset.js'))
  assert.equal(cli(['import',demo,out,'--parts','4']).code,2)
  assert.ok(original.equals(readFileSync(join(out,'asset.js'))))
  writeFileSync(join(out,'package.json'),'{"type":"module"}')
  const portable=await import(pathToFileURL(join(out,'asset.js')))
  assert.equal(createAssembly(portable.default).snapshot().length,result.parts)
  const exported=join(dir,'reexport.glb')
  const args=['export',join(out,'asset.json'),exported,'--transform',join(out,'report.json')]
  assert.equal(cli(args).code,0)
  assert.equal(cli(args).code,2)
  await validation(readFileSync(exported))
}))

test('world transforms, base colour, projected details and animation losses are reported',folder(async dir=>{
  const source={format:'chuzhao3d/1',groups:[{id:'rig',pose:{stretch:[1.2,.8],yaw:31},
    tracks:[{channel:'y',keys:[[0,5],[1,15]]}],parts:[
      {id:'plate',radii:[24,38,19],tilt:30,color:'#00aa43',marks:[{at:[0,0],radius:3,color:'#ee8844'}]},
      {id:'pole',kind:'segment',from:[0,0,0],to:[-12,34,5],radius:2}
    ]}]}
  const {bytes,info}=await exportGLB(source,{time:.5})
  assert.deepEqual(info.omittedMarks,['plate'])
  assert.deepEqual(info.animatedGroups,['rig'])
  await validation(bytes)
  const doc=await new NodeIO().readBinary(bytes)
  const node=doc.getRoot().listNodes().find(n=>n.getName()==='plate')
  assert.ok(Math.abs(node.getWorldTranslation()[1]-.01)<1e-7)
  const f=join(dir,'rig.glb')
  writeFileSync(f,bytes)
  const r=adapt(await readGLB(f))
  assert.ok(r.stats.every(s=>s.method==='ellipsoid'))
  assert.ok(r.pieces.some(p=>p.spec.material.color==='#00aa43'))
  await assert.rejects(exportGLB(source,{slices:7}))
}))

test('Draco-compressed triangles are decoded by the optional desktop dependency',folder(async dir=>{
  const io=new NodeIO().registerExtensions([KHRDracoMeshCompression])
    .registerDependencies({'draco3d.encoder':await draco.createEncoderModule()})
  const doc=new Document(),buf=doc.createBuffer()
  const pos=doc.createAccessor().setType('VEC3').setArray(new Float32Array([0,0,0,1,0,0,0,1,0])).setBuffer(buf)
  const idx=doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0,1,2])).setBuffer(buf)
  const mesh=doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION',pos).setIndices(idx))
  doc.createScene().addChild(doc.createNode('Panel').setMesh(mesh))
  doc.createExtension(KHRDracoMeshCompression).setRequired(true)
  const file=join(dir,'draco.glb')
  writeFileSync(file,await io.writeBinary(doc))
  const input=await readGLB(file)
  assert.equal(input.info.triangles,1)
  const {report}=await convert(file,{parts:4})
  assert.ok(report.warnings.includes('OPEN_OR_THIN_SURFACE'))
  assert.ok(report.parts<=4)
}))
