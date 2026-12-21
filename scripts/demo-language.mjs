// Localize generated examples at build time. No locale lookup, dictionaries
// or additional work in the frame loop on glasses. The measured pages and
// model data are deliberately outside this list.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

export function demoArguments(argv=process.argv.slice(2)){
  const flags=argv.filter(x=>x.startsWith('--lang='))
  const language=flags[0]?.slice(7)??'zh-CN'
  if(flags.length>1||!['zh-CN','zh','en'].includes(language))throw new Error('Use --lang=en or --lang=zh-CN')
  return {args:argv.filter(x=>!x.startsWith('--lang=')),language}
}

const descriptions={
  flight:'Tap to take the plane apart or reassemble it. Swipe to rotate.',
  assembly:'Tap to change visibility modes. Swipe to rotate the assembly.',
  toon:'View an ellipsoid model. Tap to change clips and swipe to rotate.',
  mesh:'View a triangle mesh. Tap to change clips and swipe to rotate.'
}
const copy={
  '出招 3D':'Chuzhao3D', '云端邮差':'Cloud Post',
  '轻点切换动作  ·  滑动旋转':'Tap for next clip  ·  Swipe to rotate',
  '轻点切换遮挡  ·  滑动旋转':'Tap for next mode  ·  Swipe to rotate',
  '滑动旋转':'Swipe to rotate', '轻点组装':'Tap to assemble', '轻点拆解':'Tap to take apart',
  ' 件':' parts', ' 面':' triangles', '静态':'Static',
  '均衡':'Contour','精确':'Per pixel','极速':'Center sort'
}

export function localizeDemo(target,scenario,language){
  if(language!=='en')return
  const appFile=join(target,'app.json')
  const app=JSON.parse(readFileSync(appFile,'utf8'))
  const page=join(target,'pages/index/index.ink')
  // Translate only complete, known string literals in our templates.
  const text=readFileSync(page,'utf8').replace(/(['"])([^'"\n]*[一-鿿][^'"\n]*)\1/g,(_,quote,label)=>{
    if(!Object.hasOwn(copy,label))throw new Error('Missing example translation for '+label)
    return quote+copy[label]+quote
  })
  app.agentName=app.window.navigationBarTitleText='Chuzhao3D'
  app.agentDesc=descriptions[scenario]
  writeFileSync(appFile,JSON.stringify(app,null,2)+'\n')
  writeFileSync(page,text)
  const manifest=join(target,'AGENTS.md')
  const original=readFileSync(manifest,'utf8')
  writeFileSync(manifest,original.replace('「打开出招 3D」','“Open Chuzhao3D”')
    .replace('出招 3D',app.agentName).replace('工具','Tools')
    .replace(/(\*\*Summary\*\*: ).+/,(_,label)=>label+app.agentDesc))
}
