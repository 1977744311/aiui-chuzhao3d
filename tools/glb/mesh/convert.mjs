import {moduleSource} from './module.mjs'
import {createCanvas} from '../platform.mjs'
import {openGLB} from '../input.mjs'
import {holdout} from '../convert.mjs'
import {diff,panel} from '../compare.mjs'
import {pack} from './pack.mjs'
import {reduce} from './reduce.mjs'
import {createMeshPlayer} from './player.mjs'

const w=256
const cameras=holdout.map(([name,yaw,pitch])=>({name,yaw,pitch,distance:840,zoom:w/(210*1.65)}))
function capture(asset){
  const player=createMeshPlayer(asset,{width:w,height:w})
  try{
    return cameras.map(camera=>{
      player.render({camera,lighting:0})
      return player.pixels.slice()
    })
  }finally{player.dispose()}
}
async function original(opened,limit){
  // Bound the temporary reference to avoid duplicating very large models.
  let vertices=0,indices=0
  opened.scene.traverse(n=>{
    for(const p of n.getMesh()?.listPrimitives()||[]){
      const count=p.getAttribute('POSITION')?.getCount()||0
      vertices+=count
      indices+=p.getIndices()?.getCount()??count
    }
  })
  if(vertices>200000||indices>900000)return null
  const asset=await pack(opened,{warnings:[]},{playerTexture:limit})
  return {center:asset.center,size:asset.size,photos:capture(asset)}
}
function compare(reference,asset,texture){
  const sheet=createCanvas(3*w+48,118+cameras.length*(w+40)),out=sheet.getContext('2d')
  out.fillStyle='#101e2e';out.fillRect(0,0,sheet.width,sheet.height)
  out.font='bold 18px sans-serif';out.fillStyle='#d9e7f4'
  out.fillText('CHUZHAO3D     /     '+asset.name,16,30,sheet.width-32)
  out.font='bold 13px sans-serif';out.fillStyle='#7ae1cc'
  for(const [i,s] of ['SOURCE MESH','REDUCED MESH','COVERAGE'].entries())out.fillText(s,16+i*(w+8),70)
  const after=capture({...asset,center:reference.center,size:reference.size})
  const rows=cameras.map(({name,yaw,pitch},row)=>{
    const a=reference.photos[row],b=after[row]
    const result=diff(a,b,w,w),y=84+row*(w+40)
    for(let col=0;col<3;col++)panel(out,16+col*(w+8),y,a,b,col,w)
    out.font='13px sans-serif';out.fillStyle='#d9e7f4'
    out.fillText(name,16,y+w+20)
    out.fillText('IoU   '+(100*result.iou).toFixed(1)+'%',24+w,y+w+20)
    out.fillText('RGB MAE   '+(result.meanColorError?.toFixed(2)??'n/a'),32+2*w,y+w+20)
    return {name,yaw,pitch,...result}
  })
  out.fillStyle='#ff904c';out.fillText('ORANGE   /   MISSING',16,sheet.height-21)
  out.fillStyle='#2fdcb3';out.fillText('GREEN   /   EXTRA',24+w,sheet.height-21)
  const total=f=>rows.reduce((s,r)=>s+f(r),0)
  const iou=total(r=>r.match)/Math.max(1,total(r=>r.match+r.missed+r.excess))
  return {sheet,independent:{width:w,height:w,referenceTextureLimit:texture,pose:'rest',
    iou:+iou.toFixed(5),worst:Math.min(...rows.map(r=>r.iou)),rows,
    changedHoles:rows.filter(r=>r.sourceHoles!==r.outputHoles).length,
    colorError:+(total(r=>r.meanColorError??255)/rows.length).toFixed(5)}}
}
export async function convertMesh(file,options={},progress=()=>{},opened){
  progress('read')
  opened=opened||await openGLB(file)
  const texture=options.texture??1024
  const limit=Math.min(1024,texture)
  progress('reference')
  const before=await original(opened,limit)
  const {glb,report}=await reduce(opened,options,progress)
  progress('skin')
  const asset=await pack(opened,report,{playerTexture:options.playerTexture??texture})
  progress('verify')
  const validation=before?compare(before,asset,limit):null
  report.independent=validation?.independent||null
  if(!before)report.warnings.push('REFERENCE_SIZE_LIMIT')
  const js=moduleSource(asset)
  report.assetModuleBytes=new TextEncoder().encode(js).byteLength
  const reasons=new Set(report.warnings)
  if(report.independent){
    if(report.independent.iou<.90)reasons.add('LOW_HELD_OUT_IOU')
    if(report.independent.worst<.80)reasons.add('POOR_SINGLE_VIEW')
    if(report.independent.changedHoles)reasons.add('PROJECTED_HOLES_CHANGED')
    if(report.independent.colorError>20)reasons.add('HIGH_COLOR_ERROR')
  }
  report.reviewReasons=[...reasons]
  report.status=reasons.size?'review':'pass'
  progress('export')
  return {glb,asset,report,js,validation:validation?.sheet}
}
