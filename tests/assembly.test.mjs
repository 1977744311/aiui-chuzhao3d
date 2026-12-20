import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync } from 'node:fs'
import { execFileSync,spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL,fileURLToPath } from 'node:url'
import { createAssembly,createScene,createModel } from '../chuzhao3d.js'
import { inspect,contactScale } from '../skills/aiui-chuzhao3d/scripts/inspect.mjs'
import { Project,compile } from '../skills/aiui-chuzhao3d/scripts/project.mjs'
import { recorder,close } from './record.mjs'
const skill=fileURLToPath(new URL('../skills/aiui-chuzhao3d/',import.meta.url))
const wheel=()=>JSON.parse(readFileSync(join(skill,'assets/wheel.json')))
const scene=parts=>({format:'chuzhao3d/1',groups:[{id:'group',parts}]})

test('arbitrary orthogonal half axes work in both renderers and exposed snapshots do not alias the model',()=>{
  const spec=scene([{id:'top',axes:[[3,4,0],[-4,3,0],[0,0,10]]},{id:'bottom',kind:'segment',from:[0,0,2],to:[9,8,5],radius:4}])
  const m=createAssembly(spec)
  const snap=m.snapshot()
  assert.deepEqual(snap[0].axes,spec.groups[0].parts[0].axes)
  snap[0].axes[0][0]=99
  assert.equal(m.snapshot()[0].axes[0][0],3)
  assert.ok(m.part('top'));assert.ok(m.group('group'));assert.equal(m.part('missing'),undefined)
  for(const visibility of ['painter','depth','contour']){
    const [js,wasm]=['js','wasm'].map(backend=>{
      const c=recorder()
      assert.equal(m.draw(c,createScene({visibility,backend}),{yaw:54,pitch:12},0).submitted,2)
      return c.log
    })
    close(js,wasm)
  }
  assert.throws(()=>createModel().ellipsoid({axes:[[1,0,0],[1,1,0],[0,0,1]]}),/perpendicular/)
  assert.throws(()=>createModel().ellipsoid({axes:[[0,0,0],[0,1,0],[0,0,1]]}))
  assert.throws(()=>m.part('top').axes([[1,2,3]]))
  assert.throws(()=>createAssembly(scene([{id:'bad',radii:[1,2,3],axes:spec.groups[0].parts[0].axes}])))
})
test('atomic update, revision conflict, checkpoint, rename and rollback',()=>{
  const p=new Project(wheel())
  const rev=p.checkpoint('approved')
  assert.throws(()=>p.edit([{op:'param',id:'radius',value:42},{op:'remove',id:'rim'}]),/Bad part pair/)
  assert.equal(p.revision,rev)
  assert.throws(()=>p.edit([{op:'rename',id:'rim',value:'tire'}]),/Duplicate/)
  p.edit([{op:'rename',id:'rim',value:'ring'},{op:'param',id:'radius',value:41}],rev)
  const {assembly,constraints}=compile(p.snapshot())
  assert.ok(assembly.part('ring'))
  assert.ok(constraints.some(c=>c.b==='ring'))
  assert.equal(assembly.snapshot()[0].axes[1][1],41)
  assert.throws(()=>p.edit([{op:'param',id:'radius',value:20}],rev),/mismatch/)
  p.rollback('approved')
  assert.deepEqual(p.snapshot(),wheel())
  assert.throws(()=>p.rollback('missing'))
  assert.throws(()=>p.edit([{op:'param',id:'__proto__',value:89}]))
  assert.throws(()=>p.edit([{op:'set',id:'cap',value:{typo:true}}]),/Unknown/)
})
test('track sampling locates the broken suspension at half a second',()=>{
  const p=new Project(wheel())
  assert.equal(inspect(p.snapshot()).checks,100)
  assert.equal(inspect(p.snapshot()).warnings,0)
  p.edit([{op:'tracks',id:'arm',value:[]}])
  const {findings}=inspect(p.snapshot())
  const issue=findings.find(f=>f.code==='OFF_AXIS')
  assert.deepEqual(issue.ids,['tire','shaft'])
  assert.equal(issue.metric,6)
  assert.match(issue.suggestion,/world centers/)
  assert.equal(issue.time,.5)
  assert.deepEqual(issue.expected,[-31.5,6,0])
  const obj=compile(wheel()).assembly
  obj.sample(.5)
  assert.equal(obj.snapshot()[0].center[1],6)
  obj.sample(1)
  assert.equal(obj.snapshot()[0].center[1],0)
})
test('intersection scale distinguishes touching, penetration and separated rotated ellipsoids',()=>{
  const ball=(x,r)=>({center:[x,0,0],axes:[[r,0,0],[0,r,0],[0,0,r]]})
  for(const x of [0,3,5,8])assert.ok(Math.abs(contactScale(ball(x,3),ball(0,2))-x/5)<1e-9)
  const source=scene([{id:'a',radii:[2,15,6],tilt:90},{id:'b',center:[16,0,0]}])
  source.constraints=[{type:'contact',a:'a',b:'b'}]
  assert.equal(inspect(source).errors,0)
  source.groups[0].parts[1].center[0]=17
  assert.equal(inspect(source).findings[0].code,'CONTACT_GAP')
  source.groups[0].parts[1].center[0]=2
  assert.equal(inspect(source).findings[0].code,'PART_INTERSECTION')
  source.constraints=[]
  assert.equal(inspect(source).findings[0].code,'UNREVIEWED_OVERLAP')
})
test('preview budget matches whole-frame fallback for 145 parts / 9 groups',()=>{
  for(const [groups,count,fallback] of [[1,145,'parts'],[9,1,'groups']]){
    const source={format:'chuzhao3d/1',groups:Array.from({length:groups},(_,g)=>({id:'g'+g,
      parts:Array.from({length:count},(_,i)=>({id:'p'+g+'-'+i,center:[i*4,g*4,0]}))}))}
    const {budget}=inspect(source)
    assert.equal(budget.fallback,fallback)
    assert.equal(createAssembly(source).draw(recorder(),createScene({backend:'wasm'}),{},0).fallback,fallback)
  }
})
test('CLI round trip writes only requested fresh files and preserves the last valid checkpoint',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'cz-model-'))
  const cli=join(skill,'scripts/author.mjs')
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd:tmp,encoding:'utf8'}))
  const invalid=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:tmp,encoding:'utf8'})
  try{
    const {revision}=run('example','original.json')
    run('checkpoint','original.json','saved.json')
    writeFileSync(join(tmp,'operations.json'),JSON.stringify([{op:'set',id:'cap',value:{center:[22,3,0]}}]))
    run('edit','original.json','operations.json','broken.json','--revision',revision)
    const result=invalid('build','broken.json','bad.mjs')
    assert.equal(result.status,1)
    assert.equal(JSON.parse(result.stdout).findings[0].code,'OFF_AXIS')
    assert.equal(existsSync(join(tmp,'bad.mjs')),false)
    assert.equal(run('rollback','saved.json','new.json').revision,revision)
    assert.equal(invalid('rollback','saved.json','new.json').status,2)
    run('build','new.json','toy.mjs','--strict')
    const mod=await import(pathToFileURL(join(tmp,'toy.mjs')))
    assert.equal(createAssembly(mod.default).models.length,2)
    assert.equal(mod.default.params,undefined)
  }finally{rmSync(tmp,{recursive:true,force:true})}
})

test('a ten millisecond height error is sampled between equal endpoints',()=>{
  const s=wheel()
  const cap=s.groups[0].parts.pop()
  s.groups.push({id:'cap-motion',parts:[cap]})
  for(const g of s.groups){
    g.tracks=[{channel:'y',keys:[[0,0],[.5,6],[.51,4,g.id==='cap-motion'?'out':'in'],[1,0]],loop:true}]
  }
  const result=inspect(s)
  const issue=result.findings.find(f=>f.code==='OFF_AXIS')
  assert.equal(issue.count,3)
  assert.equal(issue.time,.505)
  assert.ok(issue.metric>.5)
  assert.equal(inspect(s,{times:[.5,.51]}).errors,0)
})

test('composite parts suppress only internal overlap warnings, never an explicit separation rule',()=>{
  const s=scene([{id:'A',overlapGroup:'one'},{id:'B',overlapGroup:'one'},{id:'C',overlapGroup:'two'}])
  assert.equal(inspect(s).warnings,1)
  assert.equal(inspect(s).findings[0].count,2)
  assert.equal(compile(s).asset.groups[0].parts[0].overlapGroup,undefined)
  s.constraints=[{type:'separate',a:'A',b:'B'}]
  assert.equal(inspect(s).errors,1)
})
