import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { modes, poses } from '../tests/poses.js'
import * as bundled from '../chuzhao3d.js'
import * as sources from '../src/index.js'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const bytes = path => readFileSync(path)
const text = path => bytes(path).toString('utf8')
const json = path => JSON.parse(text(path))
const digest = (...paths) => paths.reduce((h,p)=>h.update(bytes(p)),createHash('sha256')).digest('hex')

assert.deepEqual(Object.keys(bundled),Object.keys(sources))
assert.ok(text('src/wasm-bytes.js').includes('sha256='+digest('wasm/surface.ts')))
assert.ok(text('src/wasm-bytes.js').includes('sha256='+digest('wasm/depth.ts','wasm/scan.ts')))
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
assert.ok(viewer.includes('id="licenses"') && !/<script [^>]*src=|<link rel="stylesheet"/.test(viewer))
assert.ok(!/^import\s/m.test(text('chuzhao3d.js')))
assert.ok(!/\b(?:fetch|eval|require|WebSocket)\s*\(/.test(text('chuzhao3d.js')))
for (const doc of ['README.md','docs/validation.md','benchmarks/README.md','skills/aiui-chuzhao3d/SKILL.md','skills/aiui-chuzhao3d/references/api.md']) {
  for (const [,dest] of text(doc).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (dest.startsWith('https://') || dest.startsWith('#')) continue
    const file = resolve(dirname(doc),dest.split('#')[0])
    assert.ok(file.startsWith(process.cwd()+'/') && existsSync(file),doc+' links to missing '+dest)
  }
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
for (const version of ['0.21.1','0.22.0']) {
  const report = json('docs/data/ink-'+version+'.json')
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
for (const file of readdirSync('docs/data')) {
  if (file.endsWith('.json')) assert.doesNotMatch(text('docs/data/'+file),/\/Users\/|\/home\/|[A-Za-z]:\\|\bserial\b|\bagentId\b/i)
}
console.log('OK · module copies, kernel sources, licenses, local links, AIUI imports, and reports')
