import { createAssembly,createScene } from '../assets/chuzhao3d.js'

export const views=[
  ['Front',0,0],['Back',180,0],['Left',90,0],['Right',-90,0],
  ['Above',-30,50],['Below',60,-35]
]
export function frame(assembly) {
  const objects=assembly.snapshot()
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for(const {center,axes} of objects)for(let j=0;j<3;j++){
    const d=Math.hypot(...axes.map(a=>a[j]))
    min[j]=Math.min(min[j],center[j]-d)
    max[j]=Math.max(max[j],center[j]+d)
  }
  const target=min.map((lo,i)=>(lo+max[i])/2)
  let radius=0
  for (const {center,axes} of objects) {
    const offset=Math.hypot(...center.map((c,j)=>c-target[j]))
    // Upper bound on the largest eigenvalue of the Gram matrix.
    const size=Math.sqrt(Math.max(...axes.map(a=>axes.reduce((s,b)=>
      s+Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]),0))))
    radius=Math.max(radius,offset+size)
  }
  const distance=Math.max(150,5*radius)
  return {target,distance,zoom:140/radius}
}

function difference(a,b) {
  let changed=0,mask=0,union=0,peak=0
  for(let i=0;i<a.length;i+=4) {
    const fa=a[i+3]>=128, fb=b[i+3]>=128
    if(fa||fb)union++
    if(fa!==fb)mask++
    let delta=0
    for(let j=0;j<4;j++)delta=Math.max(delta,Math.abs(a[i+j]-b[i+j]))
    if(delta)changed++
    peak=Math.max(peak,delta)
  }
  return {changedPixels:changed,peakDelta:peak,silhouettePixels:mask,union}
}

// Canvas is an optional authoring dependency. Compare actual colour and
// coverage separately. Neither counts hidden pixels of the same colour.
export function preview(asset,{createCanvas,time=0,quality='gloss',backend='auto'}={}) {
  const assembly=createAssembly(asset).sample(time)
  const camera=frame(assembly)
  const width=480,height=352
  const modes=['depth','contour','painter']
  const scenes=modes.map(visibility=>createScene({visibility,backend,width,height}))
  const out=createCanvas(width*3,(height+48)*views.length)
  const ctx=out.getContext('2d'), canvas=createCanvas(width,height),c=canvas.getContext('2d')
  const results=[]
  try {
    for(const [row,[label,yaw,pitch]] of views.entries()){
      let ref
      for (const [col,scene] of scenes.entries()) {
        c.clearRect(0,0,width,height)
        const stats=scene.draw(c,{...camera,yaw,pitch},assembly.models,quality)
        const pixels=c.getImageData(0,0,width,height).data
        if(!col)ref=pixels
        const diff=difference(ref,pixels)
        results.push({label,yaw,pitch,...stats,...diff})
        const x=col*width,y=row*(height+48)
        ctx.fillStyle='#101d30';ctx.fillRect(x,y,width,height+48)
        ctx.fillStyle='#22374b';ctx.fillRect(x+3,y+45,width-6,height)
        ctx.fillStyle=col?'#cedbdf':'#7fe4cf';ctx.font='bold 18px sans-serif'
        ctx.fillText(label+'   /   '+stats.visibility,x+16,y+29)
        ctx.fillStyle='#d4e1e9';ctx.font='14px sans-serif'
        ctx.fillText(col?diff.changedPixels+' px changed':'reference',x+303,y+29)
        ctx.drawImage(canvas,x,y+45)
      }
    }
    return {results,buffer:out.toBuffer('image/png'),camera}
  } finally {
    for (const scene of scenes)scene.dispose()
    canvas.width=canvas.height=out.width=out.height=1
  }
}
