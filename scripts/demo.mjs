// Prepare a new standalone project. Never merge into an existing application.
import {demoArguments,localizeDemo} from './demo-language.mjs'
import { mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..',import.meta.url))
const {args,language}=demoArguments()
const [scenario='flight',dir,variant] = args
if (!['flight','poses','orbit','soak','hold'].includes(scenario)) throw new Error('Use flight, poses, orbit, soak or hold')
const variants = {flight:['contour','auto'], poses:['contour'], orbit:['contour','all'], soak:['reuse','fresh','cycle','palette'],hold:[]}
if (language==='en' && scenario!=='flight') throw new Error('Use --lang=en with flight. Measurement pages keep their original labels.')
if (variant && !variants[scenario].includes(variant)) throw new Error('Invalid variant for this example')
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
const pages = {flight:'examples/aiui/'+page,poses:'tests/inklab/poses.ink',orbit:'benchmarks/orbit.ink',
  soak:['reuse','cycle','palette'].includes(variant)?'benchmarks/reuse.ink':'benchmarks/soak.ink',hold:'benchmarks/hold.ink'}
copy(pages[scenario],page)
if (scenario === 'poses') copy('tests/poses.js','poses.js')
if (scenario!=='hold') copy('tests/inklab/'+scenario+'.mjs','e2e/scenarios/'+scenario+'.mjs')
if (variant && variant!=='reuse') {
  function change(name,from,to) {
    const path = join(target,name), text = readFileSync(path,'utf8')
    if (!text.includes(from)) throw new Error('Missing scene setting in '+name)
    writeFileSync(path,text.replaceAll(from,to))
  }
  if (variant==='palette') {
    copy('benchmarks/palette.js','models/palette.js')
    change(page,"import {createFlight} from '../../models/flight.js'","import {createPalette} from '../../models/palette.js'")
    change(page,'this.plane=createFlight(true)',"this.plane=createPalette()\n    this.scenes=modes.map(visibility=>createScene({visibility,backend:'wasm'}))")
    change(page,"this.scene=createScene({visibility:modes[this.step%3],backend:'wasm'})",
      'this.scene=this.scenes[this.step%3]\n    this.plane.change(this.step)')
    change(page,'s.submitted!==57','s.submitted!==36')
    change(page,'    this.scene?.dispose()', "    if (this.scene) console.info('CZ3D_ATLAS '+JSON.stringify([this.step-1,this.scene.getMaterialCacheStats()]))")
    change(page,'    clearSceneCache()', '    for(const s of this.scenes||[])s.dispose()\n    this.scenes=null\n    clearSceneCache()')
    change(page,'工作区复用测试','高频换色测试')
  } else if (variant==='cycle') {
    for (const name of ['kit','fox','planet','rover']) {
      const file='models/'+name+'.js'
      copy('examples/'+file,file)
      if (name==='kit'||name==='fox') change(file,'../aiui/chuzhao3d.js','../chuzhao3d.js')
    }
    change(page,'const modes=',[
      "import {createFox} from '../../models/fox.js'",
      "import {createRover} from '../../models/rover.js'",
      "import {createPlanet} from '../../models/planet.js'",
      "const modes="
    ].join('\n'))
    change(page,'this.plane=createFlight(true)',
      "this.models=[createFlight(true),createFox(true),createRover(true),createPlanet(true)]\n    this.scenes=modes.map(visibility=>createScene({visibility,backend:'wasm'}))")
    change(page,"this.scene=createScene({visibility:modes[this.step%3],backend:'wasm'})",
      'this.scene=this.scenes[this.step%3]\n    this.plane=this.models[this.step%4]')
    change(page,'s.submitted!==57','s.submitted!==[57,40,70,108][this.step%4]')
    change(page,'    this.scene?.dispose()', '    // Keep all three scenes hot between segments.')
    change(page,'    clearSceneCache()', '    for(const s of this.scenes||[])s.dispose()\n    this.scenes=this.models=null\n    clearSceneCache()')
    change(page,'工作区复用测试','换模型与缓存测试')
  } else if (scenario==='soak') {
    change(page,"createScene({visibility,backend:'wasm'})","createScene({visibility,backend:'wasm',reuse:false})")
  } else if (scenario==='orbit' && variant==='all') {
    const test='e2e/scenarios/orbit.mjs'
    for (const file of [page,test]) {
      change(file,'ABBABAAB','ABCBCACAB')
      change(file,"['painter','depth']","['painter','contour','depth']")
    }
    change(page,"B: createScene({visibility:pair[1],backend:'wasm'})",
      "B: createScene({visibility:pair[1],backend:'wasm'}), C: createScene({visibility:pair[2],backend:'wasm'})")
    change(page,'已完成 8 段','已完成 9 段')
    change(page,'75 秒','85 秒')
    change(test,"letter==='A'?pair[0]:pair[1]","pair['ABC'.indexOf(letter)]")
  } else if (scenario==='orbit') {
    for (const file of [page,'e2e/scenarios/orbit.mjs']) change(file,"['painter','depth']","['depth','contour']")
  } else if (scenario==='poses') {
    change(page,"createScene({","createScene({visibility:'contour',")
    change(page,"stats.visibility !== 'depth'", "stats.visibility !== 'contour'")
  } else if (variant==='auto') {
    change(page,'createScene({',"createScene({ quality:'auto',targetFPS:25,")
    change(page,",quality:'gloss'",'')
  } else change(page,'createScene({',"createScene({ visibility:'contour',")
}
localizeDemo(target,scenario,language)
console.log(target)
