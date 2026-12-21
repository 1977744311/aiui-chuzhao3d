// Create a fresh, local AIUI project. Never evaluates a downloaded JS module.
import {demoArguments,localizeDemo} from './demo-language.mjs'
import {readFileSync,copyFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {createMeshPlayer} from '../chuzhao-mesh.js'
import {moduleSource} from '../tools/glb/mesh/module.mjs'
const root=resolve(import.meta.dirname,'..')
const {args,language}=demoArguments()
const [file,dir,profile,...extra]=args
if(!file||!dir||(profile!==undefined&&profile!=='--half')||extra.length)
  throw new Error('node scripts/mesh-demo.mjs <mesh.json> <new-directory> [--half] [--lang=en]')
const half=profile==='--half'
const mesh=JSON.parse(readFileSync(file,'utf8'))
const player=createMeshPlayer(mesh,half?{width:240,height:176}:{})
const clips=player.clips.length
const stats=player.render({clip:clips?0:-1,mono:true,smooth:false})
if(!stats.drawn)throw new Error('No visible triangles at startup')
player.dispose()
const target=resolve(dir)
mkdirSync(dirname(target),{recursive:true})
mkdirSync(target)
const app=JSON.parse(readFileSync(join(root,'examples/aiui/app.json')))
app.agentDesc='查看三维网格，轻点切换动作，滑动转动镜头。'
for(const name of ['AGENTS.md','app.js','canvas-boost.js','canvas-boost.LICENSE']){
  copyFileSync(join(root,'examples/aiui',name),join(target,name))
}
for(const name of ['chuzhao-mesh.js','LICENSE','THIRD_PARTY_NOTICES.txt'])copyFileSync(join(root,name),join(target,name))
function put(name,text){
  const path=join(target,name)
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,text,{flag:'wx'})
}
put('app.json',JSON.stringify(app,null,2)+'\n')
put('mesh.js',moduleSource(mesh))
let page=readFileSync(join(root,'examples/mesh.ink'),'utf8')
if(half){
  page=page.replaceAll('width:480,height:352','width:240,height:176')
    .replace('width="480" height="352"','width="240" height="176"')
    .replace('zoom:1.25','zoom:.625')
    .replace('18px sans-serif','9px sans-serif')
    .replace(',16,27)',',8,14)').replace(',16,336)',',8,168)')
}
put('pages/index/index.ink',page)
put('e2e/scenarios/mesh.mjs',readFileSync(join(root,'tests/inklab/mesh.mjs'),'utf8')
  .replace('__CLIPS__',String(clips)).replace('__COUNT__',String(stats.triangles)))
localizeDemo(target,'mesh',language)
console.log(JSON.stringify({clips,triangles:stats.triangles,workspaceBytes:stats.workspaceBytes}))
