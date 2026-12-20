import test from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {validateBytes} from 'gltf-validator'
import {NodeIO} from '@gltf-transform/core'
import {openGLB} from '../input.mjs'
import {convertMesh} from '../mesh/convert.mjs'
import {needsSurface} from '../convert.mjs'
import {createPose} from '../../../src/pose.js'
import {viewerHTML} from '../mesh/standalone.mjs'
import {createMeshPlayer} from '../../../chuzhao-mesh.js'
const path=s=>fileURLToPath(new URL('../'+s,import.meta.url))
const reef=path('samples/reef.glb')
const digest=v=>createHash('sha256').update(v).digest('hex')
const bundle=readFileSync(path('../../chuzhao-mesh.js'),'utf8')
const result=await convertMesh(reef,{triangles:2000,texture:256})

test('a bundled ordinary GLB keeps UVs, clips, skin and inverse bind matrices',async()=>{
  const {asset,glb,report}=result
  assert.equal(report.source.triangles,20888)
  assert.equal(report.triangles,2000)
  assert.equal(report.joints,3)
  assert.equal(report.status,'pass')
  assert.ok(report.independent.iou>.97)
  assert.equal(report.independent.rows.length,4)
  assert.equal(asset.maps.length,1)
  assert.deepEqual(asset.clips.map(c=>c.name),['Glide','Swim','Nod'])
  for(const bytes of [readFileSync(reef),glb]){
    const v=await validateBytes(bytes,{writeTimestamp:false})
    assert.equal(v.issues.numErrors+v.issues.numWarnings,0,JSON.stringify(v.issues.messages.slice(0,3)))
  }
  const original=await openGLB(reef)
  assert.equal(needsSurface(original),true)
  assert.equal(needsSurface(await openGLB(path('samples/dive.glb'))),false)
  const reduced=(await new NodeIO().readBinary(glb)).getRoot()
  const attributes=reduced.listMeshes()[0].listPrimitives()[0].listSemantics()
  for(const key of ['POSITION','TEXCOORD_0','JOINTS_0','WEIGHTS_0'])assert.ok(attributes.includes(key))
  assert.deepEqual(reduced.listTextures()[0].getSize(),[256,128])
  const bind=r=>r.listSkins()[0].getInverseBindMatrices().getArray()
  const tracks=r=>r.listAnimations().map(a=>a.listChannels().map(c=>[c.getTargetNode().getName(),c.getTargetPath(),
    c.getSampler().getInterpolation(),c.getSampler().getInput().getArray(),c.getSampler().getOutput().getArray()]))
  assert.deepEqual(bind(original.root),bind(reduced))
  assert.deepEqual(tracks(original.root),tracks(reduced))
})

test('seeking changes the mesh and restores the same rest pose, with a bounded working set',()=>{
  const p=createMeshPlayer(result.asset)
  const bytes=p.workspaceBytes,pixels=p.pixels
  assert.equal(bytes,1703936)
  const start=()=>{p.render();return digest(p.pixels)}
  const first=start()
  for(const [i,clip] of p.clips.entries()){
    const hashes=[]
    for(const fraction of [0,.18,.55,.81]){
      const frame={clip:i,time:clip.duration*fraction}
      const s=p.render(frame)
      assert.equal(s.triangles,2000)
      const a=digest(p.pixels)
      p.render({...frame,clip:clip.name})
      assert.equal(digest(p.pixels),a)
      hashes.push(a)
    }
    assert.equal(new Set(hashes).size,4)
    assert.equal(start(),first)
  }
  let calls=0
  const target=()=>({createImageData:(w,h)=>{calls++;return {data:new Uint8ClampedArray(w*h*4)}},
    putImageData:()=>{}})
  const contexts=[target(),target()]
  for(let i=0;i<90;i++){
    p.draw(contexts[i%2],{camera:{yaw:i*4,pitch:14},time:i/20,clip:i%3,smooth:false,mono:true})
    assert.equal(p.pixels,pixels)
    assert.equal(p.workspaceBytes,bytes)
  }
  assert.equal(calls,2)
  assert.throws(()=>p.render({clip:'__missing__'}))
  assert.throws(()=>p.render({clip:99}))
  assert.throws(()=>p.render({time:NaN}))
  p.dispose();p.dispose()
  assert.equal(p.workspaceBytes,0)
  assert.equal(p.pixels,null)
  assert.throws(()=>p.render(),/disposed/)
})

test('the single-green row path matches the coverage of the general shader over a moving orbit',()=>{
  const source=structuredClone(result.asset)
  // Force the general path with a one-level alpha test on a fully opaque map.
  const reference=structuredClone(source)
  reference.surfaces[0].cutoff=1
  const a=createMeshPlayer(source),b=createMeshPlayer(reference)
  let mask=0,total=0,green=0
  for(let i=0;i<36;i++){
    const opts={clip:i%3,time:1.1*i/36,camera:{yaw:i*10,pitch:(i%3-1)*22,zoom:1.25},mono:true,smooth:false}
    const stats=a.render(opts)
    const full=b.render(opts)
    assert.ok(stats.drawn<full.drawn)
    for(let j=0;j<a.pixels.length;j+=4){
      if(a.pixels[j+3]!==b.pixels[j+3])mask++
      if(a.pixels[j+3]&&b.pixels[j+3]){
        green+=Math.abs(a.pixels[j+1]-b.pixels[j+1]);total++
      }
    }
  }
  assert.ok(total>600000&&mask<30&&green/total<2,JSON.stringify({total,mask,green}))
  a.dispose();b.dispose()
})

test('linear, step, and cubic translation plus shortest-path rotation reset between sparse clips',()=>{
  const nodes=[{parent:-1,trs:[0,0,0,0,0,0,1,1,1,1]}]
  const clip=(mode,values,path='translation')=>({duration:1,tracks:[{node:0,path,times:[0,1],values,mode}]})
  const sample=createPose(nodes,[clip('LINEAR',[0,0,0,20,0,0]),clip('STEP',[3,0,0,4,0,0]),
    clip('CUBICSPLINE',[0,0,0,0,0,0,4,0,0,0,0,0,4,0,0,0,0,0]),
    clip('LINEAR',[0,0,0,1,0,0,0,-1],'rotation')])
  assert.equal(sample(0,.2,false)[12],4)
  assert.equal(sample(1,.99)[12],3)
  assert.equal(sample(1,1,false)[12],4)
  assert.equal(sample(1,1,true)[12],3)
  assert.equal(sample(2,.5)[12],2.5)
  assert.equal(sample(3,.5)[0],1)
  assert.equal(sample(3,.5)[12],0)
})

test('malformed player data fails before drawing and embedded names remain JSON text',()=>{
  const change=fn=>{const a=structuredClone(result.asset);fn(a);assert.throws(()=>createMeshPlayer(a))}
  change(a=>a.nodes[0].parent=1)
  change(a=>a.surfaces[0].indices='bad')
  change(a=>a.surfaces[0].indices='//////'+a.surfaces[0].indices.slice(6))
  change(a=>a.surfaces[0].map=3)
  change(a=>a.clips[0].tracks[0].times[2]=0)
  change(a=>a.maps[0].width=4097)
  assert.throws(()=>createMeshPlayer(result.asset,{width:8192}))
  const src={...result.asset,name:'</script><script>alert(1)</script>'}
  const html=viewerHTML(src,bundle)
  assert.equal(html.match(/<\/script>/gi).length,2)
  assert.ok(!html.includes(src.name))
  assert.ok(!/<script[^>]+src=/.test(html))
})

test('automatic CLI conversion and mesh-demo generate an independent app',()=>{
  const tmp=mkdtempSync(join(tmpdir(),'cz3d-reef-'))
  const run=(...args)=>spawnSync(process.execPath,args,{cwd:tmp,encoding:'utf8'})
  try{
    const cli=path('cli.mjs'),app=path('../../scripts/mesh-demo.mjs')
    const gen=run(cli,'auto',reef,'generated')
    assert.equal(gen.status,0,gen.stderr)
    assert.equal(JSON.parse(gen.stdout).toon.clips.length,3)
    assert.equal(JSON.parse(readFileSync(join(tmp,'generated','toon.json'))).format,'chuzhao3d/toon-1')
    assert.equal(run(cli,'mesh',reef,'bad','--texture','127').status,2)
    assert.equal(run(cli,'auto',reef,'generated').status,2)
    writeFileSync(join(tmp,'mesh.json'),JSON.stringify(result.asset))
    for(const half of [true,false]){
      const folder=half?'low':'full'
      const r=run(app,'mesh.json',folder,...(half?['--half']:[]))
      assert.equal(r.status,0,r.stderr)
      assert.equal(JSON.parse(r.stdout).clips,3)
      assert.equal(readFileSync(join(tmp,folder,'chuzhao-mesh.js'),'utf8'),bundle)
      assert.match(readFileSync(join(tmp,folder,'pages/index/index.ink'),'utf8'),half?/width="240"/:/width="480"/)
      assert.notEqual(run(app,'mesh.json',folder).status,0)
    }
  }finally{rmSync(tmp,{force:true,recursive:true})}
})
