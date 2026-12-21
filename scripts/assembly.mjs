// Prepare a fresh AIUI project from a data-only model. No network or device side effects.
import {demoArguments,localizeDemo} from './demo-language.mjs'
import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {compile} from '../skills/aiui-chuzhao3d/scripts/project.mjs'
import {inspect} from '../skills/aiui-chuzhao3d/scripts/inspect.mjs'
import {frame} from '../skills/aiui-chuzhao3d/scripts/preview.mjs'

const root=fileURLToPath(new URL('..',import.meta.url))
const {args,language}=demoArguments()
const [file,dir]=args
if(!file||!dir)throw new Error('node scripts/assembly.mjs <project.json> <fresh-app-directory> [--lang=en]')
const source=JSON.parse(readFileSync(file,'utf8'))
const count=source.groups.reduce((n,g)=>n+g.parts.length,0)
const report=inspect(source,{capacity:count>144?1024:144})
if(!report.ok)throw new Error(JSON.stringify(report.findings.filter(f=>f.severity==='error')))
const {assembly,asset}=compile(source)
const camera=frame(assembly)
const app=JSON.parse(readFileSync(join(root,'examples/aiui/app.json')))
app.agentDesc='轻点切换遮挡方式，滑动旋转三维模型。'
const target=resolve(dir)
mkdirSync(dirname(target),{recursive:true})
mkdirSync(target)
for(const name of ['AGENTS.md','app.js','chuzhao3d.js','LICENSE','THIRD_PARTY_NOTICES.txt','canvas-boost.js','canvas-boost.LICENSE']){
  copyFileSync(join(root,'examples/aiui',name),join(target,name))
}
const put=(name,text)=>{
  const dst=join(target,name)
  mkdirSync(dirname(dst),{recursive:true})
  writeFileSync(dst,text,{flag:'wx'})
}
put('app.json',JSON.stringify(app,null,2)+'\n')
put('asset.js','export const camera = '+JSON.stringify(camera)+'\nexport const asset = '+JSON.stringify(asset)+'\n')
put('pages/index/index.ink',readFileSync(join(root,'examples/assembly.ink')))
put('e2e/scenarios/assembly.mjs',readFileSync(join(root,'tests/inklab/assembly.mjs'),'utf8')
  .replace('__COUNT__',String(report.budget.parts)).replace('__BACKEND__',report.budget.fallback?'js':'wasm'))
localizeDemo(target,'assembly',language)
console.log(JSON.stringify({revision:report.revision,budget:report.budget,warnings:report.warnings}))
