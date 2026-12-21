// Make a local AIUI demo from a data-only toon project. Keep material
// translation off the device and perform colour conversion once.
import {demoArguments,localizeDemo} from './demo-language.mjs'
import {readFileSync,copyFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {createToonPlayer} from '../chuzhao3d.js'

const root=resolve(import.meta.dirname,'..')
const {args,language}=demoArguments()
const half=args.includes('--half')
const [file,dir,style,visibility='depth',...extra]=args.filter(s=>s!=='--half')
if(!file||!dir||extra.length||!['depth','contour','painter'].includes(visibility))
  throw new Error('node scripts/toon-demo.mjs <toon.json> <fresh-directory> [style] [depth|contour|painter] [--half] [--lang=en]')
const source=JSON.parse(readFileSync(file,'utf8'))
const original=style||source.look||'grain'
const data=source
const look=original
if(look==='plain')data.maps=[]
if(data.maps.length&&visibility!=='depth')throw new Error('Surface maps require depth. Choose plain for other modes.')
data.look=look
function luma(r,g,b){
  return Math.max(12,Math.min(255,Math.round(12+(73*r+155*g+28*b)/256)))
}
function green(s){
  const c=Number.parseInt(s.slice(1),16)
  return '#00'+luma(c>>16,c>>8&255,c&255).toString(16).padStart(2,'0')+'00'
}
for(const group of data.model.groups)for(const p of group.parts){
  if(p.color)p.color=green(p.color)
  if(typeof p.material==='string')p.material=green(p.material)
  else if(p.material){
    for(const key of ['color','edge','shine'])if(p.material[key])p.material[key]=green(p.material[key])
    if(p.material.tones)p.material.tones=p.material.tones.map(green)
  }
  for(const mark of p.marks||[])mark.color=green(mark.color)
}
for(const map of data.maps)for(const layer of map.layers){
  if(!layer.data)continue
  const b=Buffer.from(layer.data,'base64')
  for(let i=layer.runs?2:0;i<b.length;i+=layer.runs?4:2){
    const v=b.readUInt16LE(i)
    b.writeUInt16LE((luma(v>>11<<3,(v>>5&63)<<2,(v&31)<<3)>>2)<<5,i)
  }
  layer.data=b.toString('base64').replace(/=+$/,'')
}
const player=createToonPlayer(data,{visibility,...(half?{width:240,height:176}:{})})
if(!player.styles.includes(look))throw new Error('Unsupported style '+look)
const clips=player.clips.length,count=data.slots.length
player.dispose()
const target=resolve(dir)
mkdirSync(dirname(target),{recursive:true})
mkdirSync(target)
function put(name,text){
  const path=join(target,name)
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,text,{flag:'wx'})
}
const app=JSON.parse(readFileSync(join(root,'examples/aiui/app.json')))
app.agentDesc='查看椭球模型，轻点切换动作，滑动旋转。'
for(const name of ['AGENTS.md','app.js','canvas-boost.js','canvas-boost.LICENSE','chuzhao3d.js','LICENSE','THIRD_PARTY_NOTICES.txt'])
  copyFileSync(join(root,'examples/aiui',name),join(target,name))
put('app.json',JSON.stringify(app,null,2)+'\n')
put('toon.js','export const visibility='+JSON.stringify(visibility)+'\nexport default '+JSON.stringify(data)+'\n')
let page=readFileSync(join(root,'examples/toon.ink'),'utf8')
if(half){
  page=page.replaceAll('width:480,height:352','width:240,height:176')
    .replace('width="480" height="352"','width="240" height="176"')
    .replace('zoom:1.25','zoom:.625')
    .replace('18px sans-serif','9px sans-serif')
    .replace(',16,27)',',8,14)').replace(',16,336)',',8,168)')
}
put('pages/index/index.ink',page)
put('e2e/scenarios/toon.mjs',readFileSync(join(root,'tests/inklab/mesh.mjs'),'utf8')
  .replace('__CLIPS__',String(clips)).replace('__COUNT__',String(count))
  .replaceAll('CZ3D_MESH','CZ3D_TOON').replace("id:'mesh'","id:'toon'").replace('Textured mesh','Ellipsoid animation'))
localizeDemo(target,'toon',language)
console.log(JSON.stringify({clips,parts:count,style:original,visibility,half}))
