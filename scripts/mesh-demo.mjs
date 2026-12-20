// Create a fresh, local AIUI project. Never evaluates a downloaded JS module.
import {readFileSync,copyFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {createMeshPlayer} from '../chuzhao-mesh.js'
import {moduleSource} from '../tools/glb/mesh/module.mjs'
const root=resolve(import.meta.dirname,'..')
const [file,dir]=process.argv.slice(2)
if(!file||!dir)throw new Error('node scripts/mesh-demo.mjs <mesh.json> <new-directory>')
const mesh=JSON.parse(readFileSync(file,'utf8'))
const player=createMeshPlayer(mesh)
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
put('pages/index/index.ink',readFileSync(join(root,'examples/mesh.ink')))
put('e2e/scenarios/mesh.mjs',readFileSync(join(root,'tests/inklab/mesh.mjs'),'utf8')
  .replace('__CLIPS__',String(clips)).replace('__COUNT__',String(stats.triangles)))
console.log(JSON.stringify({clips,triangles:stats.triangles,workspaceBytes:stats.workspaceBytes}))
