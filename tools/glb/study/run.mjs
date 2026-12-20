// Each conversion has a fresh process and a bounded V8 heap. The optional
// download is confined to a reviewed list of pinned, hash-checked samples.
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const path=key=>join(import.meta.dirname,key)
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const [cache,output,...flags]=process.argv.slice(2)
const download=flags.includes('--download')
const selected=flags.filter(f=>f!=='--download')
assert.ok(selected.length<=1,'Choose one phase, or omit it to run every sample')
const phase=selected.length?selected[0].slice(2):'all'
assert.ok(cache&&output&&flags.every(x=>['--download','--development','--holdout','--unseen'].includes(x)),
  'node tools/glb/study/run.mjs <GLB-cache> <fresh-output> [--download] [--development | --holdout | --unseen]')
if(download)mkdirSync(cache,{recursive:true})
mkdirSync(output)
const summary=[]
const sha256=s=>createHash('sha256').update(s).digest('hex')
for(const item of read(path('fixtures.json'))){
  if(phase!=='all'&&phase!==item.phase)continue
  const {id}=item,src=resolve(cache,id+'.glb'),dir=resolve(output,id)
  try{
    if(!existsSync(src)&&download){
      const res=await fetch(item.url,{signal:AbortSignal.timeout(90000)})
      assert.ok(res.ok,'Fetch failed '+res.status)
      const bytes=new Uint8Array(await res.arrayBuffer())
      assert.equal(sha256(bytes),item.sha256)
      writeFileSync(src,bytes,{flag:'wx'})
    }
    assert.equal(sha256(readFileSync(src)),item.sha256,'Unexpected input bytes for '+id)
    for(const pass of ['original','renamed']){
      const p=spawnSync(process.execPath,['--max-old-space-size=320',path('measure.mjs'),src,dir,pass],{encoding:'utf8'})
      if(p.status!==0)throw new Error(pass+' failed: '+(p.stderr||p.signal||p.error))
    }
    const r=read(join(dir,'metrics.json')),a=read(join(dir,'original.json')),b=read(join(dir,'renamed.json'))
    const renamed={fields:b.changed,sameGeometry:a.shape===b.shape,frames:a.sums.length,
      equal:a.sums.filter((x,i)=>x===b.sums[i]).length,sameFrameCount:a.sums.length===b.sums.length}
    summary.push({id,...r,renamed})
    console.log(id,r.parts,r.clips,r.independent.iou,r.motion?.iou??'-',r.motion?.cropped??'-',
      renamed.equal+'/'+renamed.frames,renamed.sameGeometry,r.exported.errors,r.exported.warnings)
    if(!renamed.sameFrameCount||!renamed.sameGeometry||renamed.equal!==renamed.frames||r.exported.errors||r.exported.warnings)process.exitCode=1
  }catch(e){
    console.error(id,e.message.slice(0,700))
    summary.push({id,failed:true})
    process.exitCode=1
  }
  writeFileSync(join(output,'results.json'),JSON.stringify(summary,null,2)+'\n')
}
