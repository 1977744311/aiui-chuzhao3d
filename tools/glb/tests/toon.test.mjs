import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {validateBytes} from 'gltf-validator'
import {Document,NodeIO} from '@gltf-transform/core'
import {convert} from '../convert.mjs'
import {openGLB,readGLB} from '../input.mjs'
import {exportToon} from '../toon/export.mjs'
import {frames,shapeHash} from '../study/frames.mjs'
import {renameGLB} from '../study/rename.mjs'
import {viewerHTML} from '../mesh/standalone.mjs'
import {pack} from '../mesh/pack.mjs'
import {bindings} from '../toon/bake.mjs'
import {createToonPlayer} from '../../../chuzhao3d.js'

const path=name=>resolve(import.meta.dirname,'..',name)
const reef=path('samples/reef.glb')
const options={toon:true,parts:176,surfaceSize:80}
const {toon,report}=await convert(reef,options)
const source=await pack(await openGLB(reef),{warnings:[]})
source.center=report.source.sourceCenter
source.size=210/report.source.unitsPerMetre

test('same ordinary rig, different labels: same fitted geometry and pixels at rest and in motion',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'chuzhao-glb-'))
  try{
    const {bytes,renamed}=renameGLB(readFileSync(reef))
    assert.ok(renamed>4)
    const alt=join(dir,'unrelated.glb')
    writeFileSync(alt,bytes)
    const second=await convert(alt,options)
    assert.notEqual(second.toon.name,toon.name)
    assert.equal(shapeHash(toon),shapeHash(second.toon))
    assert.equal(toon.slots.length,report.parts)
    assert.ok(report.parts<=176&&report.parts>144)
    assert.ok(toon.maps.length&&toon.clips.length===3)
    assert.equal(toon.surfaces,undefined)
    assert.ok(!JSON.stringify(toon).includes('JOINTS_0'))
    const first=frames(toon,source)
    assert.equal(first.motion.frames,18)
    assert.equal(first.motion.sourceChanges,3)
    assert.equal(first.motion.outputChanges,3)
    assert.ok(first.motion.iou>.75)
    assert.equal(first.motion.empty,0)
    assert.deepEqual(first.sums,frames(second.toon,null,first.motion.clips.map(c=>c.scale)).sums)
    assert.ok(report.independent.behind>=0&&report.independent.ahead>=0)
    assert.deepEqual(report.replay.map(r=>r.views),[4,4,4])
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('standard GLB export contains only joint-parented spheres, texture and playable TRS tracks',async()=>{
  for(const style of ['plain','grain']){
    const {bytes,info}=await exportToon(toon,{style,slices:12})
    const result=await validateBytes(bytes,{writeTimestamp:false})
    assert.equal(result.issues.numErrors+result.issues.numWarnings,0,JSON.stringify(result.issues.messages.slice(0,3)))
    const doc=await new NodeIO().readBinary(bytes),root=doc.getRoot()
    assert.equal(root.listNodes().filter(n=>n.getMesh()).length,toon.slots.length)
    assert.equal(root.listSkins().length,0)
    assert.equal(root.listTextures().length,Number(style==='grain'))
    assert.equal(info.animations,3)
    assert.equal(info.triangles,120*info.parts)
    assert.deepEqual(root.listAnimations().map(a=>a.getName()),toon.clips.map(c=>c.name))
  }
})

test('metadata in a generated standalone file stays inert',()=>{
  const t={...toon,name:'</script><img src=x onerror="bad()">'}
  const html=viewerHTML(t,readFileSync(path('../../chuzhao3d.js'),'utf8'))
  assert.ok(!html.includes(t.name))
  assert.ok(html.includes('\\u003c/script>'))
  assert.ok(!/<script[^>]+src=/.test(html))
  assert.ok(html.includes('data-look="grain"'))
})

test('skin rest pose uses joint world times inverse bind, independent of the mesh node',async()=>{
  const doc=new Document(),buf=doc.createBuffer()
  const acc=(kind,array)=>doc.createAccessor().setBuffer(buf).setType(kind).setArray(array)
  const prim=doc.createPrimitive()
    .setAttribute('POSITION',acc('VEC3',new Float32Array([0,0,0,1,0,0,0,1,0])))
    .setAttribute('WEIGHTS_0',acc('VEC4',new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0])))
    .setAttribute('JOINTS_0',acc('VEC4',new Uint16Array(12)))
  const joint=doc.createNode().setTranslation([4,0,0])
  const inv=acc('MAT4',new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,-1,0,0,1]))
  const skin=doc.createSkin().addJoint(joint).setInverseBindMatrices(inv)
  const child=doc.createNode().setTranslation([100,2,5]).setMesh(doc.createMesh().addPrimitive(prim)).setSkin(skin)
  const scene=doc.createScene().addChild(child).addChild(joint)
  const src=await readGLB(null,{}, {root:doc.getRoot(),scene,used:[]})
  assert.deepEqual(src.info.sourceCenter.map(v=>v+0),[3.5,.5,0])
})

test('unsupported shape-key-only animation yields an explicit warning and no fake playable clip',async()=>{
  const doc=new Document(),buf=doc.createBuffer(),n=doc.createNode()
  const acc=v=>doc.createAccessor().setBuffer(buf).setType('SCALAR').setArray(new Float32Array(v))
  const s=doc.createAnimationSampler().setInput(acc([0,1])).setOutput(acc([0,1]))
  doc.createAnimation('deform').addSampler(s).addChannel(doc.createAnimationChannel().setSampler(s).setTargetNode(n).setTargetPath('weights'))
  const b=bindings(doc.getRoot())
  assert.equal(b.clips.length,0)
  assert.ok(b.warnings.has('MORPH_BASE_MESH_ONLY'))
  assert.ok(b.warnings.has('EMPTY_CLIP_SKIPPED'))
  assert.throws(()=>createToonPlayer({...toon,slots:toon.slots.slice(0,2)}),/binding/)
})

test('sparse damaged weights can borrow direct neighbours, but never propagate through other holes',async()=>{
  const {skinAttributes}=await import('../skin.mjs')
  const doc=new Document(),buf=doc.createBuffer()
  const acc=(kind,a)=>doc.createAccessor().setBuffer(buf).setType(kind).setArray(a)
  const prim=doc.createPrimitive()
    .setAttribute('POSITION',acc('VEC3',new Float32Array([0,0,0,-1,0,0,1,0,0,0,0,1])))
    .setAttribute('JOINTS_0',acc('VEC4',new Uint16Array([0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0])))
    .setAttribute('WEIGHTS_0',acc('VEC4',new Float32Array([NaN,NaN,NaN,NaN,1,0,0,0,1,0,0,0,0,0,0,0])))
  const skin=doc.createSkin().addJoint(doc.createNode()).addJoint(doc.createNode())
  const node=doc.createNode().setSkin(skin)
  const fixed=skinAttributes(node,prim,[[0,1,2],[0,2,3]])
  assert.equal(fixed.repaired,2)
  assert.deepEqual(fixed.w.getElement(0,[]),[.5,.5,0,0])
  assert.deepEqual(fixed.j.getElement(0,[]),[0,1,0,0])
  assert.deepEqual(fixed.j.getElement(3,[]),[1,0,0,0])
  assert.ok(Number.isNaN(prim.getAttribute('WEIGHTS_0').getElement(0,[])[0]))
  assert.throws(()=>skinAttributes(node,prim,[[0,1,2],[0,0,3]]),/No adjacent valid/)
})
