#!/usr/bin/env node
// Explicit output files only. The CLI never rewrites the input in place.
import { readFileSync,writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { Project,compile } from './project.mjs'
import { inspect } from './inspect.mjs'
import { preview } from './preview.mjs'

const help=`node author.mjs <command> ...
  example <new.json>
  check <source.json> [--rate 24] [--strict] [--constraints-only]
  edit <source.json> <operations.json> <new.json> [--revision hash]
  checkpoint <source.json> <new.json>
  rollback <checkpoint.json> <new.json>
  build <source.json> <new.js|new.mjs|new.json> [--rate 24] [--strict]
  preview <source.json> <new.png> [--time 0] [--flat] [--backend auto|wasm|js]
`
const read=f=>JSON.parse(readFileSync(f,'utf8'))
const save=(file,content)=>writeFileSync(file,content,{flag:'wx'})
const json=value=>JSON.stringify(value,null,2)+'\n'
function parse(args,allowed) {
  const options={},rest=[]
  for(let i=0;i<args.length;i++){
    const key=args[i]
    if (!key.startsWith('--')){rest.push(key);continue}
    if(!allowed.includes(key)||Object.hasOwn(options,key))throw new Error('Unexpected option '+key)
    if(['--strict','--constraints-only','--flat'].includes(key))options[key]=true
    else{
      const value=args[++i]
      if(!value||value.startsWith('--'))throw new Error('Missing value for '+key)
      options[key]=value
    }
  }
  return {rest,options}
}
async function main([cmd,...args]) {
  if(!cmd||cmd==='--help'){console.log(help);return}
  const arity=new Map([['example',1],['check',1],['edit',3],['checkpoint',2],['rollback',2],['build',2],['preview',2]])
  if(!arity.has(cmd))throw new Error(help)
  const {rest,options}=parse(args,({
    check:['--rate','--strict','--constraints-only'],edit:['--revision'],
    build:['--rate','--strict'],preview:['--time','--flat','--backend']
  })[cmd]||[])
  if(rest.length!==arity.get(cmd))throw new Error(help)
  const [input,second,third]=rest
  const doc=cmd==='example'?read(new URL('../assets/wheel.json',import.meta.url)):read(input)
  const source=cmd==='rollback'?doc.source:doc
  const project=new Project(source)
  const revision=project.revision
  let result={revision}
  if(cmd==='example'||cmd==='rollback'){
    if(cmd==='rollback'&&(doc.revision!==revision||doc.kind!=='chuzhao3d-checkpoint/1'))throw new Error('Checkpoint mismatch')
    save(rest.at(-1),json(source))
  }else if(cmd==='edit'){
    const next=project.edit(read(second),options['--revision']??revision)
    save(third,json(project.snapshot()))
    result={previous:revision,revision:next}
  }else if(cmd==='checkpoint'){
    save(second,json({kind:'chuzhao3d-checkpoint/1',revision,source}))
  }else if(cmd==='preview'){
    if(extname(second)!=='.png')throw new Error('Choose a PNG output')
    const {createCanvas}=await import('@napi-rs/canvas').catch(()=>{throw new Error('Preview needs @napi-rs/canvas. Run npm ci in the SDK checkout or install the optional preview dependency beside the skill.')})
    const {asset}=compile(source)
    const time=Number(options['--time']??0)
    const {results,buffer,camera}=preview(asset,{createCanvas,time,quality:options['--flat']?'flat':'gloss',backend:options['--backend']})
    save(second,buffer)
    result={revision,time,camera,results}
  }else{
    result=inspect(source,{rate:Number(options['--rate']??24),overlaps:!options['--constraints-only']})
    if(result.errors||(options['--strict']&&result.warnings))process.exitCode=1
    else if(cmd==='build'){
      if(!['.js','.mjs','.json'].includes(extname(second)))throw new Error('Choose a JS module or JSON output')
      const data=JSON.stringify(compile(source).asset)
      save(second,extname(second)==='.json'?data+'\n':'// Chuzhao3D '+revision+'\nexport default '+data+'\n')
    }
  }
  console.log(json(result).trimEnd())
}
main(process.argv.slice(2)).catch(err=>{
  console.error(JSON.stringify({ok:false,error:err.message}));process.exitCode=2
})
