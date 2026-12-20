// Prepare a new standalone project. Never merge into an existing application.
import { mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..',import.meta.url))
const [scenario='flight',dir,variant] = process.argv.slice(2)
if (!['flight','poses','orbit','soak'].includes(scenario)) throw new Error('Use flight, poses, orbit or soak')
if (variant && (variant!=='contour'||scenario==='soak')) throw new Error('Use contour for the optional variant')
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
const pages = {flight:'examples/aiui/'+page,poses:'tests/inklab/poses.ink',orbit:'benchmarks/orbit.ink',soak:'benchmarks/soak.ink'}
copy(pages[scenario],page)
if (scenario === 'poses') copy('tests/poses.js','poses.js')
copy('tests/inklab/'+scenario+'.mjs','e2e/scenarios/'+scenario+'.mjs')
if (variant==='contour') {
  function change(name,from,to) {
    const path = join(target,name), text = readFileSync(path,'utf8')
    if (!text.includes(from)) throw new Error('Missing scene setting in '+name)
    writeFileSync(path,text.replaceAll(from,to))
  }
  if (scenario==='orbit') {
    for (const file of [page,'e2e/scenarios/orbit.mjs']) change(file,"['painter','depth']","['depth','contour']")
  } else if (scenario==='poses') {
    change(page,"createScene({","createScene({visibility:'contour',")
    change(page,"stats.visibility !== 'depth'", "stats.visibility !== 'contour'")
  } else change(page,'createScene({',"createScene({ visibility:'contour',")
}
console.log(target)
