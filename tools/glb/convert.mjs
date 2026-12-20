// All dependencies belong to this offline tool. The generated asset is plain
// data and uses the same createAssembly() contract as hand authored projects.
import { createAssembly,createScene } from '../../chuzhao3d.js'
import { createCanvas } from './platform.mjs'
import { bindings,bake } from './toon/bake.mjs'
import { readGLB,openGLB } from './input.mjs'
import { adapt,optimize } from './adapt.mjs'
import { reference } from './compare.mjs'
import { exportGLB } from './export.mjs'

export const holdout=[['TEST A',17,15],['TEST B',125,60],['TEST C',-25,-42],['TEST D',-110,14]]
function verify(asset,cameras) {
  const capacity=asset.groups.reduce((n,g)=>n+g.parts.length,0)>144?1024:144
  const rig=createAssembly(asset),canvas=createCanvas(256,256),ctx=canvas.getContext('2d')
  return ['painter','contour','depth'].map(visibility=>{
    const scene=createScene({width:256,height:256,visibility,backend:'wasm',capacity})
    const results=cameras.map(({camera})=>{
      ctx.clearRect(0,0,256,256)
      return scene.draw(ctx,camera,rig.models,'gloss')
    })
    scene.dispose()
    if(results.some(row=>row.backend!=='wasm'||row.fallback||!row.drawn))throw new Error('Model budget or visibility check failed')
    return {visibility,backend:'wasm',views:results.length,submitted:results[0].submitted,
      drawn:results.map(s=>s.drawn)}
  })
}
export const moduleSource=asset=>'// Chuzhao3D · local static asset\nexport default '+JSON.stringify(asset)+'\n'
export const toonModule=data=>'// Chuzhao3D · articulated ellipsoid asset\nexport default '+JSON.stringify(data)+'\n'
export function needsSurface({root}){
  return Boolean(root.listSkins().length||root.listAnimations().length||
    root.listMaterials().some(m=>m.getBaseColorTexture())||
    root.listMeshes().some(m=>m.listPrimitives().some(p=>p.listTargets().length||p.getAttribute('COLOR_0'))))
}
export async function convert(file,options={},progress=()=>{},opened) {
  const {minIou=.9}=options
  if(!Number.isFinite(minIou)||minIou<0||minIou>1)throw new RangeError('minIou must be in [0,1]')
  progress('read')
  let bones
  if(options.toon){
    opened=opened||await openGLB(file)
    bones=bindings(opened.root)
    if(options.parts===undefined)options={...options,parts:1024}
  }
  const input=await readGLB(file,{...options,binding:bones?.binding},opened)
  progress('fit')
  const fit=adapt(input,options)
  progress('refine')
  const {asset,attempts,entry,compare}=optimize(input,fit,{analytic:!!bones})
  const {sheet:comparison,...training}=compare(asset,{png:true})
  compare.close()
  let toon,toonJS
  if(bones){
    progress('surface')
    toon=bake(input,asset,bones,options)
    toonJS=toonModule(toon)
    fit.warnings=fit.warnings.filter(w=>!['STATIC_POSE_ONLY','SKIN_BASE_MESH_ONLY','TEXTURE_TO_PART_COLORS'].includes(w))
    input.info.warnings=input.info.warnings.filter(w=>!['STATIC_POSE_ONLY','SKIN_BASE_MESH_ONLY'].includes(w))
    if(input.info.texturedPrimitives&&!toon.maps.length)fit.warnings.push('TEXTURE_TO_PART_COLORS')
    for(const w of bones.warnings)if(!fit.warnings.includes(w))fit.warnings.push(w)
  }
  progress('verify')
  const test=reference(input,{pixels:256,views:holdout})
  const {sheet:validation,...independent}=test(asset,{png:true,toon})
  const replay=verify(asset,test.photos)
  test.close()
  const reasons=new Set()
  if(independent.iou<minIou)reasons.add('LOW_HELD_OUT_IOU')
  if(independent.worst<Math.max(0,minIou-.10))reasons.add('POOR_SINGLE_VIEW')
  if(independent.changedHoles||training.changedHoles)reasons.add('PROJECTED_HOLES_CHANGED')
  if(independent.behind>.06)reasons.add('DEEP_SURFACE_GAPS')
  if(independent.colorError>32)reasons.add('HIGH_COLOR_ERROR')
  for(const w of fit.warnings){
    if(!['TEXTURE_TO_PART_COLORS','GROUPS_MERGED','OPEN_OR_THIN_SURFACE','RIGID_PART_ANIMATION'].includes(w))reasons.add(w)
  }
  const objects=asset.groups.flatMap(g=>g.parts)
  if(objects.length>144){
    fit.warnings.push('EXTENDED_FRAME_QUEUE')
    reasons.add('EXTENDED_FRAME_QUEUE')
  }
  const membership=new Map()
  for(const p of objects){
    const key=p.id.slice(0,p.id.lastIndexOf('.e'))
    if(!membership.has(key))membership.set(key,[])
    membership.get(key).push(p.id)
  }
  const sources=fit.stats.map(s=>({source:s.source,triangles:s.triangles,area:s.area,
    outputParts:membership.get(s.source)||[],method:s.method==='ellipsoid'?'ellipsoid':s.method==='omitted'?'omitted':
    s.method==='unresolved'?'unresolved':'approximation',unpairedRayFraction:s.unpairedRayFraction}))
  progress('export')
  const output=await exportGLB(asset,input.info)
  const js=moduleSource(asset)
  const source=structuredClone(asset)
  for(const group of source.groups)for(const part of group.parts){
    const component=part.id.slice(0,part.id.lastIndexOf('.e'))
    if(membership.get(component)?.length>1)part.overlapGroup=component
  }
  const report={
    version:1,source:input.info,mode:fit.mode,partLimit:fit.parts,resolution:fit.resolution,
    groups:asset.groups.length,parts:objects.length,capacity:objects.length>144?1024:144,assetModuleBytes:new TextEncoder().encode(js).length,
    minIou,status:reasons.size?'review':'pass',reviewReasons:[...reasons],warnings:fit.warnings,
    chosen:entry.name,attempts,training,independent,replay,output:output.info,sources
  }
  if(toon){
    report.toon={detail:toon.detail,paintedParts:toon.slots.filter(s=>s.map!==undefined).length,
      textures:toon.maps.length,inputClips:opened.root.listAnimations().length,jsBytes:new TextEncoder().encode(toonJS).byteLength,
      clips:toon.clips.map(c=>({index:c.sourceIndex,name:c.name,duration:c.duration,channels:c.tracks.length}))}
  }
  return {asset,source,js,toon,toonJS,report,comparison,validation,glb:output.bytes}
}
