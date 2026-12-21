// Compare the released engine, the new fixed shader and its adaptive mode
// in one AIUI process. Each arm owns its module, models and material pool.
import {createHash} from 'node:crypto'
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('..',import.meta.url))
const [baseline,dir,subject='planet',visibility='depth',rate,first='baseline'] = process.argv.slice(2)
const cases=['baseline','fixed','auto']
const defaults={depth:25,contour:40,painter:60}
const targets={plane:'Flight',fox:'Fox',rover:'Rover',planet:'Planet'}
const targetFPS = rate===undefined ? defaults[visibility] : Number(rate)
if (!baseline || !dir || ![...Object.keys(targets),'cycle'].includes(subject)
  || !Object.hasOwn(defaults,visibility) || !Number.isFinite(targetFPS) || targetFPS<1 || targetFPS>240 || !cases.includes(first))
  throw Error('Pass baseline.js output-directory [planet|plane|fox|rover|cycle] [depth|contour|painter] [targetFPS] [baseline|fixed|auto]')
const out=resolve(dir)
const old=readFileSync(baseline), current=readFileSync(join(root,'chuzhao3d.js'))
const sha=data=>createHash('sha256').update(data).digest('hex')
if (sha(old)!=='04ef998ac240fdf270272232c44c31ab0330403fa4e6c7bc592aea691d83187e')
  throw Error('Pass the original v0.6.0 chuzhao3d.js')
mkdirSync(dirname(out),{recursive:true})
mkdirSync(out)
function put(file,data) {
  const dest=join(out,file)
  mkdirSync(dirname(dest),{recursive:true})
  writeFileSync(dest,data)
}
for (const f of ['app.json','AGENTS.md','app.js','LICENSE','THIRD_PARTY_NOTICES.txt','canvas-boost.js','canvas-boost.LICENSE'])
  copyFileSync(join(root,'examples/aiui',f),join(out,f))
const offset=cases.indexOf(first)
const labels=cases.slice(offset).concat(cases.slice(0,offset))
const models=subject==='cycle'?Object.keys(targets):[subject]
const items={plane:57,fox:40,rover:70,planet:108}
const imports=[],factories=[],scenes=[]
for(const [i,key] of cases.entries()){
  put(key+'/engine.js',i?current:old)
  imports.push("import {createScene as scene"+i+"} from '../../"+key+"/engine.js'")
  if(models.some(m=>m!=='plane'))put(key+'/kit.js',readFileSync(join(root,'examples/models/kit.js'),'utf8').replace('../aiui/chuzhao3d.js','./engine.js'))
  const make=[]
  for(const id of models){
    const path=id==='plane'?'examples/aiui/models/flight.js':'examples/models/'+id+'.js'
    put(key+'/'+id+'.js',readFileSync(join(root,path),'utf8').replace('../chuzhao3d.js','./engine.js').replace('../aiui/chuzhao3d.js','./engine.js'))
    imports.push("import {create"+targets[id]+" as "+id+i+"} from '../../"+key+"/"+id+".js'")
    make.push(id+i+'(true)')
  }
  factories.push('['+make.join(',')+']')
  scenes.push('scene'+i+'({visibility,backend:"wasm",quality:"'+(i===2?'auto':'gloss')+'",targetFPS})')
}
const config={subject,visibility,targetFPS,order:'ABCBCACAB',labels,baseline:sha(old),current:sha(current)}
const template=readFileSync(join(root,'benchmarks/versions.ink'),'utf8')
const page=template.replace('// MODEL_IMPORTS',imports.join('\n'))
  .replace('const settings = {}','const settings = '+JSON.stringify({visibility,targetFPS,offset,counts:models.map(m=>items[m])}))
  .replace('this.subjects = []','this.subjects = ['+factories.join(',')+']')
  .replace('this.scenes = []','this.scenes = ['+scenes.join(',')+']')
put('pages/index/index.ink',page)
put('e2e/scenarios/orbit.mjs',readFileSync(join(root,'tests/inklab/orbit.mjs'),'utf8')
  .replaceAll('ABBABAAB',config.order)
  .replace("const pair = ['painter','depth']",'const pair = '+JSON.stringify(labels))
  .replace("letter==='A'?pair[0]:pair[1]","pair['ABC'.indexOf(letter)]"))
put('trial.json',JSON.stringify({...config,page:sha(page)},null,2)+'\n')
console.log(out)
