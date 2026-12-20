import {decode} from '../decode.js'
export function readMaps(data,compact=false){
  let remaining=1500000
  return new Map(data.maps.map((m,i)=>{
    if(!Array.isArray(m.layers)||m.layers.length!==6||m.radius?.length!==3||m.center?.length!==3||
       !m.radius.every(n=>n>0&&Number.isFinite(n))||!m.center.every(Number.isFinite))throw new Error('Invalid surface field')
    const layers=m.layers.map(({side,data,runs})=>{
      if(!Number.isInteger(side)||side<1||side>512)throw new Error('Invalid surface resolution')
      const n=side*side
      remaining-=n
      if(remaining<0)throw new Error('Surface pixel budget exceeded')
      if(data===null)return null
      if(runs!==undefined&&(!Number.isInteger(runs)||runs<1||runs*2>=n))throw new Error('Invalid colour runs')
      const u=decode(data,new Uint8Array(runs?runs*4:n*2))
      const pixels=new Uint16Array(u.buffer)
      if(compact&&!runs)return {side,out:pixels}
      const out=compact?new Uint16Array(n):new Uint32Array(n)
      let at=0
      for(let i=0;i<pixels.length;){
        const count=runs?pixels[i++]:1,c=pixels[i++],r=c>>11,g=c>>5&63,b=c&31
        const value=compact?c:(r*8+(r>>2))|((g*4+(g>>4))<<8)|((b*8+(b>>2))<<16)|0xff000000
        if(count===1)out[at]=value
        else out.fill(value,at,at+count)
        at+=count
      }
      if(at!==n)throw new Error('Invalid colour run length')
      return {side,out}
    })
    return [i,{center:m.center,radius:m.radius,layers}]
  }))
}
export function tex(m,x,y,z){
  const [r,s,t]=m.radius
  const a=(x-m.center[0])/r,b=(y-m.center[1])/s,c=(z-m.center[2])/t
  const ax=Math.abs(a),ay=Math.abs(b),az=Math.abs(c)
  const axis=ax>ay&&ax>az?0:ay>az?1:2
  const negative=(axis===0?a:axis===1?b:c)<0
  const area=m.layers[2*axis+Number(negative)]
  if(!area)return -1
  const {side,out}=area
  const u=Math.min(side-1,Math.max(0,Math.round(((axis===0?b:axis===1?c:a)+1)*.5*(side-1))))
  const v=Math.min(side-1,Math.max(0,Math.round(((axis===0?c:axis===1?a:b)+1)*.5*(side-1))))
  return out[v*side+u]
}
export function createPaint(asset,bindings,width,height){
  const maps=readMaps(asset),slots=new Map(asset.slots.map(s=>[s.id,s.map]))
  const byId=bindings.map(p=>maps.get(slots.get(p.id)))
  const colors=bindings.map(p=>{
    const rgb=parseInt(p.color.slice(1),16)
    return (rgb>>16)|((rgb&0xff00))|((rgb&255)<<16)
  })
  const z=new Float32Array(width*height),owner=new Uint16Array(width*height),ramps=new Int8Array(width*height)
  const seen=new Uint8Array(bindings.length),targets=new WeakMap()
  // For opaque geometry the first-hit map is sufficient for both base
  // colours and UV detail. One pixel upload replaces a second depth pass
  // and hundreds of clipped Canvas gradients.
  return (ctx,f,n,transforms,detail,direct,clear,mono)=>{
    let l=width,r=0,t=height,b=0
    z.fill(0)
    for(let j=n-1;j>=0;j--){
      const o=16+j*22
      const id=f[o],cx=f[o+1],cy=f[o+2],rx=f[o+3],ry=f[o+4],k=f[o+5],base=f[o+6],gx=f[o+7],gy=f[o+8],bulge=f[o+9]
      const qx=1/(rx*rx),qy=1/(ry*ry)
      const top=Math.max(0,Math.ceil(cy-ry-.5)),last=Math.min(height-1,Math.floor(cy+ry-.5))
      for(let y=top;y<=last;y++){
        const dy=y+.5-cy,mid=cx+k*dy,rem=1-dy*dy*qy,half=rx*Math.sqrt(Math.max(0,rem))
        const start=Math.max(0,Math.ceil(mid-half-.5)),end=Math.min(width-1,Math.floor(mid+half-.5))
        if(end<start)continue
        if(direct||byId[id]){l=Math.min(l,start);r=Math.max(r,end);t=Math.min(t,y);b=Math.max(b,y)}
        for(let x=start;x<=end;x++){
          const dx=x+.5-mid,inv=base+gx*(x+.5-cx)+gy*dy+bulge*Math.sqrt(Math.max(0,rem-dx*dx*qx))
          const i=y*width+x
          if(inv>z[i]&&inv*f[15]<=1){
            z[i]=inv;owner[i]=id
            if(direct||byId[id]){
              const u=dx/rx+.32,v=dy/ry+.50
              ramps[i]=Math.round(32-54*Math.min(1.22,Math.sqrt(u*u+v*v)))
            }
          }
        }
      }
    }
    let image
    if(clear){
      image=targets.get(ctx)
      if(!image){
        image=ctx.createImageData(width,height)
        targets.set(ctx,image)
      }
      image.data.fill(0)
      l=t=0;r=width-1;b=height-1
    }else{
      if(r<l||b<t)return 0
      image=ctx.getImageData(l,t,r-l+1,b-t+1)
    }
    const pixels=image.data
    seen.fill(0)
    let drawn=0
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
      const i=y*width+x
      if(!z[i])continue
      const id=owner[i],map=detail&&byId[id]
      if(!seen[id]){seen[id]=1;drawn++}
      if(!map&&!direct)continue
      let color=colors[id]
      if(map){
        const q=1/z[i],u=(x+.5-f[13])/f[12],v=-(y+.5-f[14])/f[12]
        const m=transforms[bindings[id].node]
        const a=f[0]-m[9]+q*(f[3]+u*f[6]+v*f[9]),e=f[1]-m[10]+q*(f[4]+u*f[7]+v*f[10])
        const c=f[2]-m[11]+q*(f[5]+u*f[8]+v*f[11])
        const sample=tex(map,(m[0]*a+m[3]*e+m[6]*c)*m[12],(m[1]*a+m[4]*e+m[7]*c)*m[12],(m[2]*a+m[5]*e+m[8]*c)*m[12])
        if(sample!==-1)color=sample
      }
      const j=4*((y-t)*(r-l+1)+x-l)
      // Keep the centre highlight and falloff of a rounded grain when
      // substituting its surface colour. A flat decal hides its volume.
      const v0=ramps[i],offset=v0>0?v0:0,scale=1-Math.abs(v0)/255
      pixels[j]=offset+scale*(color&255)
      pixels[j+1]=offset+scale*(color>>8&255)
      pixels[j+2]=offset+scale*(color>>16&255)
      pixels[j+3]=255
      if(mono){
        pixels[j+1]=20+(pixels[j]*73+pixels[j+1]*155+pixels[j+2]*28)/256
        pixels[j]=pixels[j+2]=0
      }
    }
    ctx.putImageData(image,l,t)
    return drawn
  }
}
