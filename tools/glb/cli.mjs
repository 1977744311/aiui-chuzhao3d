#!/usr/bin/env node
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {resolve,join,dirname} from 'node:path'
import {compile} from '../../skills/aiui-chuzhao3d/scripts/project.mjs'
import {readGLB,openGLB} from './input.mjs'
import {convert,needsSurface} from './convert.mjs'
import {convertMesh} from './mesh/convert.mjs'
import {exportToon} from './toon/export.mjs'
import {exportGLB} from './export.mjs'
const usage=`node tools/glb/cli.mjs inspect <model.glb>
node tools/glb/cli.mjs auto <model.glb> <new-directory> [--strict]
node tools/glb/cli.mjs toon <model.glb> <new-directory> [--parts 1..1024] [--detail auto|all|none] [--surface-size 320] [--strict]
node tools/glb/cli.mjs import <model.glb> <new-directory> [--mode painter|contour|depth]
    [--parts 1..1024] [--resolution 24..128] [--size 210] [--nodes A,B] [--min-iou 0.90] [--strict]
node tools/glb/cli.mjs mesh <model.glb> <new-directory> [--triangles 12000] [--texture 1024] [--player-texture 512] [--strict]
node tools/glb/cli.mjs export <toon.json> <new.glb> [--style grain|plain] [--slices 28]
node tools/glb/cli.mjs export <project.json> <new.glb> [--time seconds] [--slices 32] [--units-per-metre 1000] [--transform report.json]
`
function parse(args,allowed) {
  const rest=[],opts={}
  for(let i=0;i<args.length;i++){
    const key=args[i]
    if(!key.startsWith('--')){rest.push(key);continue}
    const name=key.slice(2).replace(/-([a-z])/g,(_,s)=>s.toUpperCase())
    if(!allowed.includes(name)||Object.hasOwn(opts,name))throw new Error('Unexpected option '+key)
    if(name==='strict'){opts.strict=true;continue}
    const value=args[++i]
    if(!value||value.startsWith('--'))throw new Error('Missing argument for '+key)
    if(name==='nodes')opts.nodes=value.split(',')
    else if(['mode','transform','detail','style'].includes(name))opts[name]=value
    else {
      opts[name]=Number(value)
      if(!Number.isFinite(opts[name]))throw new Error('Expected a number for '+key)
    }
  }
  return {rest,opts}
}
const json=o=>JSON.stringify(o,null,2)+'\n'
const save=(f,v)=>writeFile(f,v,{flag:'wx'})
async function main([cmd,...args]){
  if(!cmd||cmd==='--help'){console.log(usage);return}
  const choices=new Map([['inspect',[]],['auto',['strict']],['import',['mode','parts','resolution','size','nodes','minIou','strict']],
    ['toon',['parts','resolution','size','nodes','mode','detail','surfaceSize','strict','minIou']],
    ['mesh',['triangles','texture','playerTexture','strict']],
    ['export',['time','slices','unitsPerMetre','transform','style']]])
  if(!choices.has(cmd))throw new Error(usage)
  const {rest,opts}=parse(args,choices.get(cmd))
  if(rest.length!==(cmd==='inspect'?1:2))throw new Error(usage)
  const [input,output]=rest
  const opened=['auto','inspect'].includes(cmd)?await openGLB(input):undefined
  if(cmd==='auto')cmd=needsSurface(opened)?'toon':'import'
  if(cmd==='inspect'){
    const info=(await readGLB(input,{},opened)).info
    console.log(json({...info,recommended:needsSurface(opened)?'toon':'import',
      animations:opened.root.listAnimations().map(c=>c.getName()),
      jointCounts:opened.root.listSkins().map(s=>s.listJoints().length)}).trimEnd())
    return
  }
  if(cmd==='export'){
    const source=JSON.parse(await readFile(input,'utf8'))
    if(source.format==='chuzhao3d/toon-1'){
      if(opts.time!==undefined||opts.transform||opts.unitsPerMetre!==undefined)throw new Error('Toon files include their own transform and clips')
      const {bytes,info}=await exportToon(source,{style:source.look??'grain',...opts})
      await save(output,bytes)
      console.log(json(info).trimEnd())
      return
    }
    if(opts.style)throw new Error('Use --style with a toon project')
    const {asset}=compile(source)
    if(opts.transform){
      if(opts.unitsPerMetre!==undefined)throw new Error('Choose --transform or --units-per-metre')
      const {source}=JSON.parse(await readFile(opts.transform,'utf8'))
      if(!Number.isFinite(source?.unitsPerMetre)||!Array.isArray(source?.sourceCenter))throw new Error('Invalid transform report')
      opts.unitsPerMetre=source.unitsPerMetre
      opts.sourceCenter=source.sourceCenter
    }
    const {bytes,info}=await exportGLB(asset,opts)
    await save(output,bytes)
    console.log(json(info).trimEnd())
    return
  }
  if(cmd==='mesh'){
    const {asset,js,report,glb,validation}=await convertMesh(input,opts,undefined,opened)
    const folder=resolve(output)
    await mkdir(dirname(folder),{recursive:true})
    await mkdir(folder)
    const files={'mesh.json':json(asset),'mesh.js':js,'report.json':json(report),'adapted.glb':glb}
    if(validation)files['validation.png']=validation.toBuffer('image/png')
    for(const [name,data] of Object.entries(files))await save(join(folder,name),data)
    const {triangles,glbBytes,status,reviewReasons,player,independent}=report
    console.log(json({triangles,glbBytes,status,reviewReasons,player,iou:independent?.iou,files:Object.keys(files)}).trimEnd())
    if(opts.strict&&status==='review')process.exitCode=1
    return
  }
  const {source,js,report,comparison,validation,glb,toon,toonJS}=await convert(input,{...opts,toon:cmd==='toon'},undefined,opened)
  const folder=resolve(output)
  await mkdir(dirname(folder),{recursive:true})
  await mkdir(folder)
  const outputs={'asset.json':json(source),'asset.js':js,'report.json':json(report),
    'comparison.png':comparison.toBuffer('image/png'),'validation.png':validation.toBuffer('image/png'),'adapted.glb':glb}
  if(toon){
    outputs['toon.js']=toonJS
    outputs['toon.json']=json(toon)
  }
  for(const [name,data] of Object.entries(outputs))await save(join(folder,name),data)
  const {status,reviewReasons,parts,groups,warnings,independent,chosen}=report
  console.log(json({status,reviewReasons,parts,groups,chosen,warnings,testIoU:independent.iou,worstView:independent.worst,
    toon:report.toon,files:Object.keys(outputs)}).trimEnd())
  if(opts.strict&&status==='review')process.exitCode=1
}
main(process.argv.slice(2)).catch(error=>{console.error(JSON.stringify({ok:false,error:error.message}));process.exitCode=2})
