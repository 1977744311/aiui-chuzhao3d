// Spend one part per connected surface in descending area, then refine the
// largest remaining interior gaps. The resulting source can be edited by name.
import { fitEllipsoid,rounded } from './math.mjs'
import { lathe,sweep } from './profile.mjs'
import { fieldFit } from './field.mjs'
import { reference,angles } from './compare.mjs'
import { refine,recolor } from './refine.mjs'
import { patches } from './patches.mjs'
import { hex } from './input.mjs'
export const budgets={painter:48,contour:72,depth:96}

function average(part) {
  const rgb=[0,0,0]
  for(const triangle of part.triangles){
    const c=part.sample(triangle,1/3,1/3)
    for(let j=0;j<3;j++)rgb[j]+=c[j]
  }
  return rgb.map(k=>k/part.triangles.length)
}
export function adapt(input,{mode='contour',parts=budgets[mode],resolution=72}={}){
  if(!Object.hasOwn(budgets,mode))throw new Error('Expected painter, contour or depth')
  if(!Number.isInteger(parts)||parts<1||parts>1024)throw new RangeError('Expected 1..1024 parts')
  if(!Number.isInteger(resolution)||resolution<24||resolution>128)throw new RangeError('Expected 24..128 samples')
  const selected=input.parts.slice(0,parts)
  const groupKeys=[...new Set(selected.map(p=>p.node))]
  const warnings=new Set(input.info.warnings)
  const stats=[],pieces=[],fields=[]
  let remainingCells=6400000
  if(groupKeys.length>8)warnings.add('GROUPS_MERGED')
  if(input.parts.length>parts)warnings.add('COMPONENT_BUDGET')
  const groupIndex=new Map(groupKeys.map((n,i)=>[n,i>=7&&groupKeys.length>8?'merged':n]))
  function node(part,shape,index) {
    const name=part.name+'.e'+index
    const material={color:hex(shape.rgb),lineWidth:0,shine:false}
    if(part.opacity<1)material.opacity=part.opacity
    const spec={id:name,center:shape.center.map(rounded),axes:shape.axes.map(d=>d.map(rounded)),material}
    return {spec,source:part.name,group:groupIndex.get(part.node)}
  }
  function add({part,meta},shape){
    pieces.push(node(part,shape,++meta.count))
  }
  for(const part of input.parts){
    const meta={source:part.name,triangles:part.triangles.length,count:0,area:rounded(part.area)}
    stats.push(meta)
    if(stats.length>parts){meta.method='omitted';continue}
    const exact=fitEllipsoid(part.points,part.triangles)
    if(exact){
      meta.method='ellipsoid'
      add({part,meta},{...exact,rgb:average(part)})
    }else{
      meta.method='solid-fit'
      // Limit simultaneous working grids for models with many large overlapping shells.
      const reserve=(selected.length-stats.length)*26**3
      const maxSide=Math.max(24,Math.floor(Math.cbrt(Math.max(0,remainingCells-reserve)))-7)
      const field=fieldFit(part,input.info.normalizedSize,Math.min(resolution,maxSide))
      if(maxSide<resolution)warnings.add('ADAPTIVE_GRID_LIMIT')
      remainingCells-=field.cells
      meta.unpairedRayFraction=rounded(field.openFraction)
      if(field.openFraction>.15)warnings.add('OPEN_OR_THIN_SURFACE')
      if(!(field.score>0)){meta.method='unresolved';warnings.add('UNRESOLVED_GEOMETRY');continue}
      const profile=lathe(part)
      meta.rotational=!!profile
      const e={part,field,meta,profile}
      add(e,field.emit())
      fields.push(e)
    }
  }
  const firstPass=pieces.length
  while(pieces.length<parts){
    let best=null
    for(const f of fields)if(f.field.score>0&&(!best||f.field.score>best.field.score))best=f
    if(!best)break
    add(best,best.field.emit())
  }
  if(!pieces.length)throw new Error('No representable geometry at this resolution')
  for (const f of fields){
    f.meta.uncoveredFraction=rounded(f.field.missing)
    f.field=null // release distance fields before the camera comparison
  }
  if(input.info.texturedPrimitives)warnings.add('TEXTURE_TO_PART_COLORS')
  const proposals=new Map()
  function source(count=pieces.length,strategy='hybrid') {
    const chosen=pieces.slice(0,count)
    const fitting=new Map()
    if(strategy!=='solid'){
      for(const {part,meta,profile} of fields){
        const n=chosen.filter(p=>p.source===part.name).length
        if(!n)continue
        if(strategy==='profile'&&profile){
          const shapes=sweep(profile,n,average(part))
          if(shapes.length)fitting.set(part.name,shapes.map((p,i)=>node(part,p,i+1)))
          continue
        }
        const thin=meta.unpairedRayFraction>.4||n===1&&meta.uncoveredFraction>.48
        const approximate=meta.uncoveredFraction>.18&&n<=6
        if(strategy==='surface'||strategy==='overlap'||thin||((strategy==='hybrid'||strategy==='profile')&&approximate)){
          const dense=strategy==='overlap'&&n>=12
          const key=part.name+'@'+n+'@'+dense
          if(!proposals.has(key))proposals.set(key,patches(part,n,dense).map((p,i)=>node(part,p,i+1)))
          fitting.set(part.name,proposals.get(key).slice())
        }
      }
    }

    const groups=new Map()
    for(const shape of chosen){
      const record=fitting.has(shape.source)?fitting.get(shape.source).shift():shape
      if(!record)continue
      const {spec,group}=record
      if(!groups.has(group))groups.set(group,{id:group,parts:[]})
      groups.get(group).parts.push(spec)
    }
    return {format:'chuzhao3d/1',name:input.info.file.replace(/\.glb$/i,''),groups:[...groups.values()]}
  }
  return {pieces,stats,firstPass,source,mode,parts,resolution,warnings:[...warnings]}
}

function rank(r,depth) {
  return r.iou*.8+r.worst*.2-.004*r.changedHoles-.0005*r.colorError-(depth?.45*r.behind+.26*r.ahead:0)
}
export function optimize(input,fit,{pixels=192,analytic=false}={}) {
  const evaluate=reference(input,{pixels,analytic})
  const exact=new Set(fit.stats.filter(p=>p.method==='ellipsoid').map(p=>p.source+'.e1'))
  const depth=fit.parts>144
  const attempts=[],seen=new Set()
  let best
  function consider(name,asset){
    const hash=JSON.stringify(asset)
    if(seen.has(hash))return
    seen.add(hash)
    const report=evaluate(asset)
    const entry={name,count:asset.groups.reduce((n,g)=>n+g.parts.length,0),
      iou:report.iou,worst:report.worst,changedHoles:report.changedHoles,colorError:report.colorError,behind:report.behind,ahead:report.ahead,score:rounded(rank(report,depth))}
    attempts.push(entry)
    if(!best||entry.score>best.entry.score)best={asset,entry}
  }
  const total=fit.pieces.length
  for(const method of ['solid','thin','hybrid','surface','profile'])consider(method,fit.source(total,method))
  if(total>144)consider('overlap',fit.source(total,'overlap'))
  if(total>fit.firstPass+3)consider('compact',fit.source(Math.max(fit.firstPass,Math.ceil(total*.7))))
  if(exact.size<total){
    consider(best.entry.name+'+refined',refine(best.asset,evaluate.photos,pixels,exact,depth?input.info.normalizedSize:0))
    consider(best.entry.name+'+color',recolor(best.asset,evaluate.photos,pixels,exact,analytic))
  }
  // Keep subtle ramps on fitted surfaces. A full glossy highlight on each
  // proxy makes a smooth source look like many separate metallic balls.
  for(const p of best.asset.groups.flatMap(g=>g.parts)){
    const rgb=[1,3,5].map(i=>parseInt(p.material.color.slice(i,i+2),16))
    const light=k=>hex(rgb.map(c=>c+(255-c)*k))
    p.material.tones=[light(.14),p.material.color,hex(rgb.map(c=>c*.88)),light(.045)]
  }
  return {...best,attempts,compare:evaluate}
}
