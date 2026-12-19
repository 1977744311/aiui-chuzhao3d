// Prepare a new standalone project. Never merge into an existing application.
import { mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..',import.meta.url))
const [scenario='flight',dir] = process.argv.slice(2)
if (!['flight','poses','orbit'].includes(scenario)) throw new Error('Use flight, poses or orbit')
const target = resolve(dir || join(root,'dist',scenario))
if (existsSync(target)) throw new Error('Use a fresh output directory: '+target)
function copy(from,to) {
  const file = join(target,to)
  mkdirSync(dirname(file),{recursive:true})
  copyFileSync(join(root,from),file)
}
for (const path of ['AGENTS.md','app.js','app.json','chuzhao3d.js','LICENSE','THIRD_PARTY_NOTICES.txt',
  'canvas-boost.js','canvas-boost.LICENSE','models/flight.js']) copy('examples/aiui/'+path,path)
const page = 'pages/index/index.ink'
const pages = {flight:'examples/aiui/'+page,poses:'tests/inklab/poses.ink',orbit:'benchmarks/orbit.ink'}
copy(pages[scenario],page)
if (scenario === 'poses') copy('tests/poses.js','poses.js')
copy('tests/inklab/'+scenario+'.mjs','e2e/scenarios/'+scenario+'.mjs')
console.log(target)
