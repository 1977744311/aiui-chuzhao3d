// Offline only. A project contains data, never scripts. The loader and tools
// share one geometry implementation via the bundled SDK.
import { createHash } from 'node:crypto'
import { createAssembly } from '../assets/chuzhao3d.js'

export const format='chuzhao3d/1'
const idPattern=/^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,95}$/u
function id(value) {
  if(typeof value!=='string'||!idPattern.test(value)||['__proto__','prototype','constructor'].includes(value))throw new Error('Invalid name '+String(value))
  return value
}
function fields(obj,allowed,label) {
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw new TypeError('Expected object for '+label)
  for(const name of Object.keys(obj))if(!allowed.includes(name))throw new Error('Unknown '+label+' field '+name)
}
function names(list,what) {
  if(!Array.isArray(list))throw new TypeError('Expected '+what+' array')
  const seen=new Set()
  for(const entry of list){
    const name=id(entry.id)
    if(seen.has(name))throw new Error('Duplicate '+what+' '+name)
    seen.add(name)
  }
  return seen
}
function resolveParams(item,params) {
  if(typeof item==='string' && item.startsWith('$')) {
    const key=id(item.slice(1))
    if (!Object.hasOwn(params,key))throw new Error('Missing parameter '+key)
    return params[key]
  }
  if(Array.isArray(item))return item.map(v=>resolveParams(v,params))
  if(item && typeof item==='object')return Object.fromEntries(Object.entries(item).map(([k,v])=>[k,resolveParams(v,params)]))
  if(typeof item==='number'&&!Number.isFinite(item))throw new TypeError('Non-finite number')
  return item
}
const groupFields=['id','pose','parts','tracks']
const poseFields=['position','yaw','lean','spin','pivot','scale','stretch','shift','breath']
const common=['id','kind','material','color','marks','bias','breathe','overlapGroup']
const shapeFields=[...common,'center','radii','axes','tilt','splay']
const lineFields=[...common,'from','to','radius']
const materialFields=['color','tones','edge','lineWidth','opacity','shine']
const knownTypes=['allow','separate','contact','coaxial','distance']
export function revision(source) {
  return createHash('sha256').update(JSON.stringify(source)).digest('hex')
}
export function compile(source) {
  fields(source,['format','name','params','groups','constraints'],'project')
  if(source.format!==format)throw new Error('Expected '+format)
  if(source.name!==undefined && typeof source.name!=='string')throw new Error('Invalid project name')
  const params=source.params??{}
  if(typeof params!=='object'||Array.isArray(params))throw new Error('Invalid parameters')
  for(const [k,v] of Object.entries(params)){
    id(k)
    if(!(Number.isFinite(v)||typeof v==='string'&&/^#[\da-f]{6}$/i.test(v)))throw new Error('Expected a number or #rrggbb in '+k)
  }
  const groups=resolveParams(source.groups,params)
  const overlapGroups=new Map()
  names(groups,'group')
  const parts=names(groups.flatMap(group=>group.parts),'part')
  if(!parts.size)throw new Error('Empty model')
  for(const group of groups){
    fields(group,groupFields,'group')
    if(group.pose!==undefined)fields(group.pose,poseFields,'pose')
    for(const t of group.tracks??[])fields(t,['channel','keys','loop'],'track')
    for(const p of group.parts){
      fields(p,p.kind==='segment'?lineFields:shapeFields,'part '+p.id)
      if(p.overlapGroup!==undefined){
        overlapGroups.set(p.id,id(p.overlapGroup))
        delete p.overlapGroup
      }
      if (p.breathe!==undefined&&typeof p.breathe!=='boolean')throw new Error('Invalid breathe flag')
      if (p.material!==undefined && p.color!==undefined)throw new Error('Ambiguous color on '+p.id)
      if(p.material!==undefined && typeof p.material!=='string')fields(p.material,materialFields,'material')
      if(p.marks!==undefined&&!Array.isArray(p.marks))throw new Error('Expected marks array')
      for(const m of p.marks??[])fields(m,['at','radius','color','radiusY','tilt','offset','arc','width','text'],'mark')
    }
  }
  const constraints=resolveParams(source.constraints??[],params)
  if(!Array.isArray(constraints))throw new Error('Expected constraints array')
  for(const c of constraints) {
    if(!knownTypes.includes(c.type))throw new Error('Unknown rule '+c.type)
    const extras=c.type==='coaxial'?['axis','tolerance']:c.type==='distance'?['min','max']:[]
    fields(c,['type','a','b',...extras],'rule')
    if(!parts.has(c.a)||!parts.has(c.b)||c.a===c.b)throw new Error('Bad part pair '+c.a+' '+c.b)
    if (c.type==='coaxial'&&!['x','y','z'].includes(c.axis))throw new Error('Expected coaxial axis x, y or z')
    for(const k of ['tolerance','min','max'])if(k in c&&!(Number.isFinite(c[k])&&c[k]>=0))throw new Error('Invalid '+k)
    if(c.type==='distance'&&((c.min===undefined&&c.max===undefined)||c.min>c.max))throw new Error('Invalid distance interval')
  }
  const asset={format,name:source.name||'Untitled',groups}
  return {asset,constraints,overlapGroups,assembly:createAssembly(asset),revision:revision(source)}
}

function modify(source,edit) {
  const {op,id:target,group,value}=edit
  const locate=(list,key)=>{const found=list.find(x=>x.id===key);if(!found)throw new Error('Missing '+key);return found}
  if(op==='param'){
    fields(edit,['op','id','value'],'param')
    source.params??={}
    source.params[id(target)]=value
  }else if(op==='addGroup'||op==='addPart'||op==='addRule'){
    fields(edit,op==='addPart'?['op','group','value']:['op','value'],op)
    const list=op==='addGroup'?source.groups:op==='addRule'?(source.constraints??=[]):locate(source.groups,group).parts
    list.push(value)
  }else if(op==='rules'){
    fields(edit,['op','value'],op)
    source.constraints=value
  }else if(op==='pose'||op==='tracks'){
    fields(edit,['op','id','value'],op)
    const g=locate(source.groups,target)
    if(op==='pose'){
      fields(value,poseFields,'pose')
      g.pose={...g.pose,...value}
    }else g.tracks=value
  }else if(op==='set'||op==='remove'||op==='rename'){
    fields(edit,op==='remove'?['op','id']:['op','id','value'],op)
    const part=locate(source.groups.flatMap(g=>g.parts),target)
    if(op==='set'){
      if('id' in value)throw new Error('Use rename for part names')
      fields(value,part.kind==='segment'?lineFields:shapeFields,op)
      for(const [k,v] of Object.entries(value)) {
        if(v===null)delete part[k]
        else part[k]=v
      }
    }else if(op==='remove'){
      for(const g of source.groups)g.parts=g.parts.filter(p=>p!==part)
    }else{
      part.id=id(value)
      for(const rule of source.constraints??[])for(const key of ['a','b'])if(rule[key]===target)rule[key]=value
    }
  }else throw new Error('Unknown operation '+op)
}

export class Project {
  #source
  #checkpoints=new Map()
  constructor(source){compile(source);this.#source=structuredClone(source)}
  get revision(){return revision(this.#source)}
  snapshot(){return structuredClone(this.#source)}
  checkpoint(label){id(label);if(this.#checkpoints.has(label))throw new Error('Checkpoint exists');this.#checkpoints.set(label,this.#source);return this.revision}
  rollback(label){if(!this.#checkpoints.has(label))throw new Error('Unknown checkpoint');this.#source=this.#checkpoints.get(label);return this.revision}
  edit(operations,expected=this.revision) {
    if(expected!==this.revision)throw new Error('Revision mismatch')
    if(!Array.isArray(operations)||!operations.length)throw new TypeError('Expected an operation list')
    const draft=this.snapshot()
    for(const edit of structuredClone(operations))modify(draft,edit)
    compile(draft)
    this.#source=draft
    return this.revision
  }
}
