// Source triangles and fitted ellipsoids are rendered by independent paths.
// Compare base colours without studio lighting, post effects or outlines.
import {createCanvas} from './platform.mjs'
import {createScene,createAssembly,createToonPlayer} from '../../chuzhao3d.js'
import {makeView,viewport} from '../../src/camera.js'
import {raster} from './raster.mjs'
import {firstHit,surfaceError} from './refine.mjs'
import {dot,sub} from './math.mjs'

export const angles=[['FRONT',0,0],['RIGHT',-90,0],['ABOVE',0,90],['REAR',180,0],
  ['LEFT',90,0],['BELOW',0,-90],['ORBIT A',-37,19],['ORBIT B',138,-27]]
const rounded=v=>+v.toFixed(5)
function triangles(parts,screen,cam){
  const view=makeView(cam,screen)
  const {width,height}=screen
  const depth=new Float64Array(width*height),rgba=new Uint8ClampedArray(width*height*4)
  for (const part of parts){
    const xy=new Map()
    for(const p of part.points){
      const v=sub(p,view.C),q=1/dot(v,view.f)
      xy.set(p,[view.cx-.5+view.focal*dot(v,view.r)*q,view.cy-.5-view.focal*dot(v,view.u)*q,q])
    }
    for(const tri of part.triangles){
      const a=xy.get(tri[0]),b=xy.get(tri[1]),c=xy.get(tri[2])
      raster(a,b,c,width,height,(x,y,u,v)=>{
        const z=(1-u-v)*a[2]+u*b[2]+v*c[2],i=y*width+x
        if(z<depth[i])return
        const rgb=part.sample(tri,u*b[2]/z,v*c[2]/z)
        depth[i]=z
        rgba[i*4]=rgb[0];rgba[i*4+1]=rgb[1];rgba[i*4+2]=rgb[2];rgba[i*4+3]=255
      })
    }
  }
  return {rgba,depth}
}
function holes(pixels,w,h) {
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h)
  let count=0
  for(let i=0;i<seen.length;i++){
    if(seen[i]||pixels[4*i+3]>=128)continue
    let a=0,b=1,edge=false
    queue[0]=i;seen[i]=1
    while(a<b){
      const p=queue[a++]
      if(p<w||p>=w*(h-1)||!(p%w)||p%w===w-1)edge=true
      for(const k of [p-w,p+w,p-1,p+1]){
        if(k<0||k>=seen.length||seen[k]||pixels[4*k+3]>=128)continue
        seen[k]=1;queue[b++]=k
      }
    }
    if(!edge && b>=12)count++
  }
  return count
}
export function diff(a,b,w,h) {
  let missed=0,excess=0,match=0,total=0
  for(let i=0;i<a.length;i+=4){
    const on=a[i+3]>=128,fit=b[i+3]>=128
    if(on&&fit){
      match++
      for(let j=0;j<3;j++)total+=Math.abs(a[i+j]-b[i+j])
    }else if(on)missed++
    else if(fit)excess++
  }
  const union=match+missed+excess
  return {iou:union?rounded(match/union):0,missed,excess,match,meanColorError:match?rounded(total/(3*match)):null,
    sourceHoles:holes(a,w,h),outputHoles:holes(b,w,h)}
}
export function panel(ctx,x,y,source,fit,kind,size) {
  const image=ctx.createImageData(size,size)
  for(let i=0;i<source.length;i+=4){
    const a=source[i+3]>=128,b=fit[i+3]>=128
    let rgb
    if(kind===2)rgb=a&&b?[78,115,136]:a?[255,144,76]:b?[47,220,179]:null
    else if(kind===1?b:a){
      const data=kind===1?fit:source
      rgb=[data[i],data[i+1],data[i+2]]
    }
    if(!rgb)rgb=[28,44,62]
    image.data[i]=rgb[0];image.data[i+1]=rgb[1];image.data[i+2]=rgb[2];image.data[i+3]=255
  }
  ctx.putImageData(image,x,y)
}
export function reference(input,{pixels=240,views=angles,analytic=false}={}) {
  const width=pixels,height=pixels,size=input.info.normalizedSize,screen=viewport({width,height})
  const photos=views.map(([name,yaw,pitch])=>{
    const camera={yaw,pitch,distance:Math.max(size*4,300),zoom:pixels/(size*1.65)}
    return {name,camera,...triangles(input.parts,screen,camera)}
  })
  const canvas=createCanvas(width,height),ctx=canvas.getContext('2d')
  const scene=createScene({width,height,visibility:'depth',backend:'wasm',capacity:1024})
  const compare=(asset,{png=false,toon}={})=>{
    const m=analytic||toon?null:structuredClone(asset)
    for(const group of m?.groups||[])for(const p of group.parts){
      const color=p.material?.color??p.color??'#53bfe6'
      p.material={tones:[color,color,color,color],lineWidth:0,shine:false}
      delete p.color
    }
    const model=m?createAssembly(m):null
    const parts=asset.groups.flatMap(g=>g.parts)
    const colors=analytic?parts.map(p=>parseInt(p.material.color.slice(1),16)):null
    const player=toon?createToonPlayer(toon,{width,height}):null
    const sheet=png?createCanvas(3*width+48,118+photos.length*(height+40)):null
    const out=sheet?.getContext('2d')
    if(out){
      out.fillStyle='#101e2e';out.fillRect(0,0,sheet.width,sheet.height)
      out.font='bold 18px sans-serif';out.fillStyle='#d9e7f4';out.fillText('CHUZHAO3D     /     '+input.info.file,16,30,sheet.width-32)
      out.font='bold 13px sans-serif';out.fillStyle='#7ae1cc'
      for(const [i,s] of ['GLB  /  SOURCE',toon?'TOON  /  ELLIPSOIDS':'ELLIPSOID FIT','COVERAGE'].entries())out.fillText(s,16+i*(width+8),70)
    }
    const rows=[]
    let intersection=0,union=0
    for(const [row,{name,camera,rgba,depth}] of photos.entries()){
      const hit=firstHit(parts,makeView(camera,screen),width)
      let fit
      if(analytic&&!player){
        const rgbaFit=new Uint8ClampedArray(width*height*4)
        for(let j=0;j<hit.owner.length;j++){
          const id=hit.owner[j]
          if(id<0)continue
          const c=colors[id],k=4*j
          rgbaFit[k]=c>>16;rgbaFit[k+1]=(c>>8)&255;rgbaFit[k+2]=c&255;rgbaFit[k+3]=255
        }
        fit=rgbaFit
      }else{
        ctx.clearRect(0,0,width,height)
        const stats=player?player.draw(ctx,{camera}):scene.draw(ctx,camera,model.models,'flat')
        if(stats.backend!=='wasm'||stats.fallback)throw new Error('Unexpected fallback on '+name)
        fit=ctx.getImageData(0,0,width,height).data
      }
      const result=diff(rgba,fit,width,height)
      const relief=surfaceError(hit.depth,depth,size)
      rows.push({name,yaw:camera.yaw,pitch:camera.pitch,...result,...relief})
      intersection+=result.match;union+=result.match+result.missed+result.excess
      if(out){
        const y=84+row*(height+40)
        for(let col=0;col<3;col++)panel(out,16+col*(width+8),y,rgba,fit,col,width)
        out.font='13px sans-serif';out.fillStyle='#d9e7f4'
        out.fillText(name,16,y+height+20)
        out.fillText('IoU   '+(100*result.iou).toFixed(1)+'%',24+width,y+height+20)
        out.fillText('Holes   '+result.sourceHoles+' → '+result.outputHoles,32+2*width,y+height+20)
      }
    }
    if(out){
      out.fillStyle='#ff904c';out.fillText('ORANGE   /   MISSING',16,sheet.height-21)
      out.fillStyle='#2fdcb3';out.fillText('GREEN   /   EXTRA',24+width,sheet.height-21)
    }
    player?.dispose()
    const iou=union?rounded(intersection/union):0,worst=Math.min(...rows.map(r=>r.iou))
    const changedHoles=rows.filter(r=>r.outputHoles!==r.sourceHoles).length
    const colorError=rounded(rows.reduce((s,r)=>s+(r.meanColorError??255),0)/rows.length)
    const mean=key=>rounded(rows.reduce((n,r)=>n+r[key],0)/rows.length)
    return {iou,worst,colorError,changedHoles,behind:mean('behind'),ahead:mean('ahead'),rows,width,height,sheet}
  }
  const close=()=>{scene.dispose();canvas.width=canvas.height=1;photos.length=0}
  return Object.assign(compare,{photos,pixels,close})
}
