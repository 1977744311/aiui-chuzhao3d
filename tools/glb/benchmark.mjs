// Serial runs. Only --download can fetch the four pinned CC0 fixtures.
import {createHash} from 'node:crypto'
import {readFile,writeFile,mkdir,access} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {validateBytes} from 'gltf-validator'
import assert from 'node:assert/strict'

const revision='6927e3f720516e33929f0361d564a2c075f4b3d2'
const samples={
  dive:'c9ad2cc651ede2e54f90b13c5794460c2a0efc8d6f92a6ff8a530ff8de5ea0aa',
  hub:'dcdf4cdc33758547d0dad8466fce559ef4551128d0dc2e913813a61a0acc2c6c',
  Avocado:'ccc9c3ce56423720b09399c2351537207cd5a65f859f9e6e2f30922762f3abd4',
  WaterBottle:'b337e526fd6a162013c2984aeec163f5fbb4f717252724dfc3f3458bd51df94b',
  ToyCar:'01a60862de55cd4b9f3acfab0b0def86451800f9c42467fcd61052c16cb9838c',
  Lantern:'a79458c4b02d695187a952f23a63b8bf278e7bc3d316a3c2a314f2d6974181f1'
}
const sha=data=>createHash('sha256').update(data).digest('hex')
const [cache,directory,flag,...rest]=process.argv.slice(2)
assert.ok(cache&&directory&&!rest.length&&(!flag||flag==='--download'),
  'node tools/glb/benchmark.mjs <fixture-dir> <fresh-output-dir> [--download]')
if(flag)await mkdir(cache,{recursive:true})
await mkdir(directory)
const rows=[]
for(const [name,digest] of Object.entries(samples)){
  const local=['hub','dive'].includes(name)
  const file=resolve(local?join(import.meta.dirname,'samples'):cache,name+'.glb')
  const url=local?null:'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/'+revision+
    '/Models/'+name+'/glTF-Binary/'+name+'.glb'
  if(flag&&url)try{await access(file)}catch(error){
    if(error.code!=='ENOENT')throw error
    const res=await fetch(url,{signal:AbortSignal.timeout(60000)})
    assert.ok(res.ok,'Cannot fetch '+name)
    const bytes=new Uint8Array(await res.arrayBuffer())
    assert.equal(sha(bytes),digest)
    await writeFile(file,bytes,{flag:'wx'})
  }
  assert.equal(sha(await readFile(file)),digest,'Unexpected revision for '+name)
  const output=join(directory,name)
  const run=spawnSync(process.execPath,['--max-old-space-size=320',join(import.meta.dirname,'cli.mjs'),
    'import',file,output,'--parts',name==='dive'?'96':'80'],{encoding:'utf8'})
  assert.equal(run.status,0,run.stderr||String(run.error))
  const r=JSON.parse(await readFile(join(output,'report.json'),'utf8'))
  assert.equal(r.source.sha256,digest)
  assert.equal(r.independent.rows.length,4)
  assert.equal(r.training.rows.length,8)
  assert.ok(r.replay.length===3&&r.replay.every(v=>v.backend==='wasm'&&v.submitted===r.parts&&v.views===4))
  const bytes=await readFile(join(output,'adapted.glb'))
  const {issues,validatorVersion}=await validateBytes(bytes,{writeTimestamp:false})
  assert.equal(issues.numErrors+issues.numWarnings,0,JSON.stringify(issues.messages.slice(0,3)))
  const {source,partLimit,parts,groups,assetModuleBytes,chosen,status,reviewReasons,warnings,
    independent,training,output:exported,replay}=r
  const {file:filename,sha256,triangles,components,texturedPrimitives}=source
  rows.push({name,file:filename,url,sha256,triangles,components,texturedPrimitives,partLimit,parts,groups,
    assetModuleBytes,chosen,status,reviewReasons,warnings,independent,training,replay,
    exported:{bytes:exported.bytes,triangles:exported.triangles,sha256:sha(bytes),
      validatorVersion,errors:issues.numErrors,warnings:issues.numWarnings}})
  console.log(name,triangles,parts,assetModuleBytes,independent.iou,independent.worst,status,reviewReasons)
}
await writeFile(join(directory,'results.json'),JSON.stringify({
  node:process.version,platform:process.platform,arch:process.arch,revision,rows
},null,2)+'\n',{flag:'wx'})
