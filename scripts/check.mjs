import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { modes, poses } from '../tests/poses.js'
import { exhibits } from '../examples/web/catalog.js'
import * as bundled from '../chuzhao3d.js'
import * as sources from '../src/index.js'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const bytes = path => readFileSync(path)
const text = path => bytes(path).toString('utf8')
const json = path => JSON.parse(text(path))
const digest = (...paths) => paths.reduce((h,p)=>h.update(bytes(p)),createHash('sha256')).digest('hex')

assert.deepEqual(Object.keys(bundled),Object.keys(sources))
assert.ok(text('src/wasm-bytes.js').includes('sha256='+digest('wasm/toon.ts')))
assert.ok(text('src/wasm-bytes.js').includes('sha256='+digest('wasm/surface.ts','wasm/prepare.ts','wasm/frame.ts')))
assert.ok(text('src/wasm-bytes.js').includes('sha256='+digest('wasm/depth.ts','wasm/scan.ts','wasm/rows.ts','wasm/outline.ts')))
for (const dir of ['examples/aiui','skills/aiui-chuzhao3d/assets']) {
  for (const name of ['chuzhao3d.js','LICENSE','THIRD_PARTY_NOTICES.txt']) {
    assert.ok(bytes(name).equals(bytes(join(dir,name))),dir+'/'+name+' needs a rebuild')
  }
}
assert.equal(digest('examples/aiui/canvas-boost.js'),'06861f1e6be713c0158eadc404c45b282df5fef6ecfe4594b32ded5d9076049c')
assert.ok(bytes('LICENSE').equals(bytes('examples/aiui/canvas-boost.LICENSE')))
const viewer = text('examples/playground.html')
assert.equal(text('docs/index.html'),viewer,'The online viewer must match the offline example')
assert.ok(viewer.includes(text('examples/web/style.css').trim()))
assert.ok(viewer.includes('data:image/png;base64,'+bytes('docs/data/v07/flight-0.png').toString('base64')), 'Embed the device screenshot for offline viewing')
for (const name of ['depth','contour','painter']) assert.ok(viewer.includes('option value="'+name+'"'))
assert.ok(viewer.includes('id="licenses"') && !/<script [^>]*src=|<link rel="stylesheet"/.test(viewer))
assert.ok(!/^import\s/m.test(text('chuzhao3d.js')))
assert.ok(!/\b(?:fetch|eval|require|WebSocket)\s*\(/.test(text('chuzhao3d.js')))
// Scan the documentation itself so translations and future guides are checked.
function checkDocs(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const doc=join(dir,entry.name)
    if (entry.isDirectory()) {
      if (!entry.name.startsWith('.') && !['node_modules','dist','out','coverage','playwright-report','e2e','data'].includes(entry.name)) checkDocs(doc)
      continue
    }
    if (!entry.isFile() || !doc.endsWith('.md')) continue
    const body=text(doc)
    const targets=[...body.matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)]
    for (const [,md,html] of targets) {
      const dest=md||html
      if (dest.startsWith('https://')) continue
      const [path,fragment]=dest.split('#')
      const file=path ? resolve(dirname(doc),path) : resolve(doc)
      assert.ok(file.startsWith(process.cwd()+'/') && existsSync(file),doc+' links to missing '+dest)
      if (fragment && file.endsWith('.md')) {
        const content=text(file)
        const headings=Array.from(content.matchAll(/^#+ (.+)$/gm),m=>
          m[1].toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replace(/ /g,'-'))
        assert.ok(headings.includes(fragment)||content.includes('id="'+fragment+'"'),doc+' links to missing #'+fragment)
      }
    }
    if(doc.endsWith('.zh-CN.md')){
      const base=doc.replace('.zh-CN.md','.md')
      assert.ok(body.includes(']('+entry.name.replace('.zh-CN.md','.md')+')') && text(base).includes(']('+entry.name+')'),doc+' needs reciprocal language links')
    }
  }
}
checkDocs('.')
const readmes=['README.md','README.zh-CN.md'].map(text)
const snippet=body=>body.match(/```html\n([\s\S]*?)```/)[1]
const example=snippet(readmes[0]).trim()
assert.equal(example,snippet(readmes[1]).trim())
const pageExample=viewer.match(/<code id="sample">([\s\S]*?)<\/code>/)[1]
  .replace(/<\/?(?:i|em)>/g,'').replaceAll('&lt;','<').replaceAll('&gt;','>')
assert.equal(pageExample,example,'The website and README must show the same working AIUI page')
for(const block of ['script def','script setup','page','style'])assert.ok(example.includes('<'+block+'>'))
for(const body of readmes){
  for(const doc of ['CHANGELOG.md','ROADMAP.md','docs/validation.md','docs/credits.md'])assert.ok(body.includes(']('+doc+')'))
}
for(const ver of [3,5,6,7]){
  const archive='/blob/v0.'+ver+'.0/docs/v0.'+ver+'.md'
  assert.ok(text('CHANGELOG.md').includes(archive))
  if(ver!==3)assert.ok(text('docs/v0.'+ver+'.md').includes(archive))
}
for(const page of ['index','compare','convert','performance']){
  const content=text('docs/'+page+'.html')
  assert.ok(content.includes('id="language"') && content.includes('data-en='),page+' needs language controls')
}
const app = json('examples/aiui/app.json')
assert.deepEqual(app.permissions,[])
assert.deepEqual(app.pages,['pages/index/index'])
for (const name of ['examples/aiui/pages/index/index.ink','tests/inklab/poses.ink','benchmarks/orbit.ink']) {
  const file = text(name)
  assert.equal(JSON.parse(file.match(/<script def>(.*?)<\/script>/s)[1]).navigationBarTitleText,app.agentName)
  assert.ok(file.includes('<page>') && file.includes('export default {'))
  for (const [,spec] of file.matchAll(/from '([^']+)'/g)) {
    if (spec==='wx') continue
    if (spec==='../../poses.js') { assert.equal(name,'tests/inklab/poses.ink'); continue }
    assert.ok(existsSync(resolve('examples/aiui/pages/index',spec)),spec)
  }
}

let first
for (const backend of ['js','wasm']) {
  const report = json('docs/data/occlusion-'+backend+'.json')
  assert.equal(report.backend,backend)
  assert.equal(report.step,1)
  assert.deepEqual(report.rows.map(x=>x.pitch),[-26,14,52])
  for (const r of report.rows) {
    assert.equal(r.views,360)
    assert.equal(r.depthWrong,0)
    assert.equal(r.boundaryOther,0)
    assert.equal(r.boundaryMatched+r.boundaryMixed+r.boundaryOther,r.boundary)
    assert.ok(r.interior>0 && r.painterWrong>0)
  }
  if (!first) first=report.rows
  else assert.deepEqual(first,report.rows)
}
let observed
for (const backend of ['js','wasm']) {
  const report = json('docs/data/gallery-'+backend+'.json')
  assert.equal(report.backend,backend)
  assert.equal(report.grid,'moving')
  assert.equal(report.step,1)
  assert.equal(report.width,480)
  assert.equal(report.height,352)
  assert.deepEqual(report.results.map(r=>r.id),exhibits.map(e=>e.id))
  for (const [i,entry] of report.results.entries()) {
    const model = exhibits[i].create()
    assert.equal(entry.parts,model.models.reduce((n,m)=>n+m.count,0))
    assert.deepEqual(entry.rows.map(r=>r.pitch),[-26,14,52])
    for (const r of entry.rows) {
      assert.equal(r.views,360)
      assert.equal(r.depthWrong,0)
      assert.equal(r.boundaryOther,0)
      assert.equal(r.boundaryMatched+r.boundaryMixed+r.boundaryOther,r.boundary)
      assert.equal(r.contourMatched+r.contourMixed+r.contourOther,r.boundary)
      assert.ok(r.interior>0 && r.painterWrong>r.contourWrong && r.contourWrong>=0)
    }
  }
  if (!observed) observed=report.results
  else assert.deepEqual(observed,report.results)
}
const rows = observed.flatMap(result=>result.rows)
for (const key of ['views','interior','painterWrong','contourWrong','boundary']) {
  const number = rows.reduce((n,r)=>n+r[key],0).toLocaleString('en-US')
  assert.ok(text('docs/validation.md').includes(number),'Validation guide needs '+key)
}
for (const version of ['0.21.1','0.22.0']) for (const prefix of ['','contour-']) {
  const report = json('docs/data/'+prefix+'ink-'+version+'.json')
  assert.deepEqual(report.modes,modes)
  assert.equal(report.flight.steps,20)
  assert.equal(report.fixed.steps,127)
  assert.equal(report.fixed.build,version)
  assert.deepEqual(report.rows.map(r=>r.pose),poses)
  for (const row of report.rows) {
    assert.equal(row.sha256.length,modes.length)
    assert.equal(new Set(row.sha256).size,1)
    assert.match(row.sha256[0],/^[a-f0-9]{64}$/)
    assert.equal(row.identical,true)
  }
  assert.equal(new Set(report.rows.map(r=>r.sha256[0])).size,poses.length)
}
for (const file of readdirSync('docs/data',{recursive:true})) {
  if (file.endsWith('.json')) assert.doesNotMatch(text('docs/data/'+file),/\/Users\/|\/home\/|[A-Za-z]:\\|\bserial\b|\bagentId\b/i)
}
console.log('OK · module copies, kernel sources, licenses, local links, AIUI imports, and reports')

const fixtures=json('tools/glb/study/fixtures.json')
const conversions=json('docs/data/grains.json')
const web=json('docs/data/v05/browser.json')
const report=text('docs/credits.md')
const samplePage=text('docs/compare.html')
assert.equal(web.httpRequests,0)
assert.equal(conversions.length,fixtures.length)
assert.equal(conversions.length,web.rows.length)
assert.equal(readdirSync('docs/data/grains').length,fixtures.length)
assert.ok(text('docs/convert.html').includes(text('chuzhao3d.js')))
assert.ok(text('docs/convert.html').includes("connect-src 'none'"))
assert.ok(viewer.includes('./compare.html')&&viewer.includes('./convert.html'))
assert.ok(samplePage.includes('Chuzhao3D')&&samplePage.includes('Third-party notices'))
for(const entry of conversions){
  const {id,parts,clips,renamed,exported,blender,pair,independent,motion}=entry
  const sample=fixtures.find(f=>f.id===id)
  assert.equal(entry.sha256,sample.sha256)
  assert.ok(report.includes(sample.source)&&report.includes('compare.html#'+id))
  assert.deepEqual(entry.settings,conversions[0].settings)
  assert.ok(parts>0&&parts<=1024&&entry.settings.parts===1024)
  assert.equal(independent.rows.length,4)
  assert.equal(renamed.frames,4+clips*6)
  assert.ok(renamed.sameGeometry&&renamed.sameFrameCount&&renamed.frames===renamed.equal)
  if(clips)assert.equal(motion.frames,6*clips)
  const browser=web.rows.find(v=>v.id===id)
  assert.deepEqual([browser.parts,browser.clips,browser.iou,browser.repaired],[parts,clips,independent.iou,entry.repairedSkinVertices])
  assert.equal(exported.errors+exported.warnings+browser.errors+browser.warnings,0)
  assert.deepEqual([blender.actions,blender.objects,blender.textured],[clips,parts,exported.painted])
  assert.equal(pair.path,'./data/grains/'+id+'-'+pair.sha256.slice(0,12)+'.bin')
  assert.ok(samplePage.includes(pair.path))
  const file=join('docs',pair.path)
  assert.equal(digest(file),pair.sha256)
  const packed=JSON.parse(gunzipSync(bytes(file)))
  assert.equal(packed.mesh.name,id)
  assert.equal(packed.toon.name,id)
  assert.equal(packed.toon.slots.length,parts)
  assert.equal(packed.toon.clips.length,clips)
  assert.equal(packed.toon.format,'chuzhao3d/toon-1')
  assert.ok(!packed.toon.surfaces&&!packed.toon.design)
}
// These immutable captures identify the v0.5.0 release, even after a rebuild
// of the current checkout. The live SDK copies are checked above.
const release05='eb42c9030f051ccaca5f5f0abb38c1d20112ad1137e551c1fc23674eb2585ba8'
for(const sample of ['fox','robot','robot-half']){
  const name='docs/data/v05/rg1-'+sample
  const record=json(name+'.json')
  assert.equal(record.sdkSha256,release05)
  const gaps=record.displayGapsNs.flat()
  assert.equal(record.aggregate.displayFps,+(1e9*gaps.length/gaps.reduce((a,b)=>a+b,0)).toFixed(2))
  assert.equal(digest(name+'.png'),record.shots[record.captureIndex].sha256)
  assert.equal(conversions.find(x=>x.id===record.model).parts,record.parts)
}
console.log('OK · GLB sources, browser downloads, Blender imports, rename checks and published display evidence')

// Keep the short-test comparison, offline viewer and distributed SDK tied to
// the same measured build. Older results stay pinned after the next release.
const release06='04ef998ac240fdf270272232c44c31ab0330403fa4e6c7bc592aea691d83187e'
{
  const rg = json('docs/data/v06/manifest.json')
  assert.equal(release06,rg.sdkSha256['v0.6.0'])
  assert.equal(release05,rg.sdkSha256['v0.5.0'])
  // Pin the original measured rates independently of the archived prose.
  const expected={
    rg1:{v05:[54.84,20.66,11.47],v06:[59.86,38.90,27.58]},
    rg2:{v05:[58.71,20.80,11.96],v06:[59.66,41.29,29.16]}
  }
  for (const device of ['rg1','rg2']) {
    for (const version of ['v05','v06']) {
      const rows = json('docs/data/v06/'+device+'-'+version+'.json')
      assert.equal(rows.length,9)
      const names = rows.map(row => row.visibility)
      assert.deepEqual(names,Array.from(rg.order,c=>rg.labels[c]))
      for (const [index,mode] of ['painter','contour','depth'].entries()) {
        const gaps = rows.filter(row=>row.visibility===mode).flatMap(row=>row.displayGapsNs)
        const fps = (gaps.length*1e9/gaps.reduce((a,b)=>a+b,0)).toFixed(2)
        assert.equal(+fps,expected[device][version][index])
      }
    }
  }
  console.log('OK · archived v0.6.0 comparisons')
}

if (json('package.json').version === '0.7.0') {
  const folder='docs/data/v07/'
  const rg=json(folder+'manifest.json')
  const doc=text('docs/validation.md')
  const online=text('docs/performance.html')
  const chart=JSON.parse(text(folder+'report.js').replace(/^const measurements = /,''))
  const memory=json(folder+'rg1-memory.json')
  for(const workload of ['v07','release']){
    const {startKiB,samplesKiB,settledKiB}=memory[workload]
    const overall=(settledKiB-startKiB)/1024, warm=(settledKiB-samplesKiB[2])/1024
    assert.equal(chart.memory[workload].growth,overall)
    assert.equal(chart.memory[workload].warmGrowth,warm)
    assert.ok(doc.includes('| +'+overall.toFixed(2)+' | +'+warm.toFixed(2)+' |'))
  }
  assert.equal(digest('chuzhao3d.js'),rg.sdkSha256['v0.7.0'])
  assert.equal(bytes('chuzhao3d.js').length,rg.sdkBytes)
  assert.equal(release06,rg.sdkSha256['v0.6.0'])
  assert.equal(digest('examples/aiui/models/flight.js'),rg.modelSha256)
  assert.equal(digest('examples/aiui/canvas-boost.js'),rg.canvasBoostSha256)
  assert.equal(digest('benchmarks/hold.ink'),rg.pageSha256.hold)
  const costs=json(folder+'rg1-draw.json')
  assert.equal(digest('benchmarks/interleave.ink'),costs.pageSha256)
  assert.equal(costs.engines.baseline,release06)
  assert.equal(costs.engines.fixed,rg.sdkSha256['v0.7.0'])
  assert.equal(costs.rows.reduce((n,r)=>n+r[2],0),1000)
  assert.equal(rg.rg1.model,'RG-glasses')
  const screenshots=json(folder+'rg1-poses.json')
  assert.equal(screenshots.sdkSha256,rg.sdkSha256['v0.7.0'])
  assert.deepEqual(screenshots.poses,poses)
  assert.deepEqual(screenshots.modes,modes)
  assert.equal(screenshots.rows.length,8)
  assert.ok(screenshots.rows.every(row=>row.hashes.length===4 && row.jsDirectBuffered.changed===0))
  assert.deepEqual(screenshots.interaction,['0 -43 wasm 57','1 -43 wasm 57','1 -8 wasm 57','0 -8 wasm 57','0 -43 wasm 57','0 -43 wasm 57'])
  assert.equal(screenshots.reopened,true)
  for(const name of ['flight-0.png','flight-1.png']) assert.equal(digest(folder+name),screenshots.images[name])
  for(const file of ['planet','rover','fox','kit']){
    const source=text('examples/models/'+file+'.js').replaceAll('../aiui/chuzhao3d.js','../chuzhao3d.js')
    assert.equal(createHash('sha256').update(source).digest('hex'),rg.models[file+'.js'])
  }
  assert.ok(viewer.includes('option value="auto"') && viewer.includes('id="qualityState"'))
  assert.ok(viewer.includes('./performance.html') && online.includes('./data/v07/report.js'))
  const order=Array.from(rg.order,c=>rg.labels[c])
  const fps=rows=>{
    const gaps=rows.flatMap(r=>r.displayGapsNs)
    assert.ok(gaps.length && gaps.every(n=>Number.isSafeInteger(n)&&n>0))
    return gaps.length*1e9/gaps.reduce((a,b)=>a+b,0)
  }
  for(const run of [...rg.shortOrder,...rg.reverseOrder,'rg1-v06-rested','rg1-long']){
    const data=json(folder+run+'.json')
    assert.deepEqual((data.rows||data).map(r=>r.visibility),order)
  }
  for(const v of ['v06','v07']){
    for(const mode of Object.values(rg.labels)){
      const readRun=name=>json(folder+name+'.json').filter(r=>r.visibility===mode)
      const one=fps(readRun('rg1-'+v+'-rested'))
      assert.equal(one,chart.rested[v].overall[mode].fps)
      const series=[...rg.shortOrder,...rg.reverseOrder].filter(n=>n.includes(v))
      assert.equal(series.length,4)
      const combined=fps(series.flatMap(readRun))
      assert.equal(combined,chart.paired[v][mode].fps)
      for(const value of [combined,one]){
        assert.ok(doc.includes(value.toFixed(2)))
      }
      if(v==='v07'){
        const subject=mode==='depth'?'plane':mode
        const values=[chart.trials[subject].fixed.fps,combined,chart.long.later[mode].fps]
        const cells=values.map(v=>'<td>'+v.toFixed(2)+'</td>').join('')
        assert.ok(viewer.includes(cells),'Viewer telemetry mismatch for '+mode)
      }
    }
  }
  const subjects=['plane','contour','painter']
  const summary=[
    subjects.map(subject=>chart.trials[subject].fixed.fps),
    ['depth','contour','painter'].map(mode=>chart.paired.v07[mode].fps),
    ['depth','contour','painter'].map(mode=>chart.long.later[mode].fps)
  ]
  for(const body of readmes)for(const rates of summary){
    assert.ok(body.includes('| '+rates.map(value=>value.toFixed(2)).join(' | ')+' |'),'README display rates differ from report')
  }
  for(const [subject,orders] of Object.entries(rg.trials)){
    const runs=json(folder+'rg1-'+subject+'.json')
    assert.equal(runs.length,3)
    runs.forEach((rows,i)=>{
      assert.deepEqual(rows.map(row=>row.arm),Array.from(rg.order,c=>orders[i].labels['ABC'.indexOf(c)]))
      assert.ok(rows.every(r=>r.targetFPS===orders[i].targetFPS && r.visibility===orders[i].visibility))
    })
    for(const arm of ['baseline','fixed','auto']){
      const rate=fps(runs.flat().filter(r=>r.arm===arm))
      assert.equal(rate,chart.trials[subject][arm].fps)
      assert.ok(doc.includes(rate.toFixed(2)))
    }
  }
  console.log('OK · v0.7.0 SDK, RG1 display windows, rotated trials and interactive report')
}
