// Software triangle rasterizer. Vertex records: xyz, uv, rgba, four u16
// joint IDs, four u8 weights, three i8 normal components, padding. The JS
// loader validates all spans and indices before handing them to this module.
@inline function sat(x:f32):i32 {return <i32>min<f32>(255,max<f32>(0,x+.5))}
@inline function shade(c:i32,k:f32):i32{return sat(<f32>(c&255)*k)}
@inline function transform(p:usize,x:f32,y:f32,z:f32):f32{
  return load<f32>(p)*x+load<f32>(p,16)*y+load<f32>(p,32)*z+load<f32>(p,48)
}
@inline function wrap(x:f32,mode:i32):f32 {
  if(mode==33071)return min<f32>(1,max<f32>(0,x))
  if(mode==33648)return 1-abs<f32>(1-(x-2*Mathf.floor(.5*x)))
  return x-Mathf.floor(x)
}
export function clear(image:usize,depth:usize,count:i32):void{
  memory.fill(image,0,<usize>count*4)
  memory.fill(depth,0,<usize>count*4)
}
export function unpack(at:usize,into:usize,n:i32,alpha:i32):void{
  for(let i=0;i<n;i++){
    const c=<i32>load<u16>(at+2*i)
    let r=0,g=0,b=0,a=255
    if(alpha){
      r=(c>>12)*17;g=((c>>8)&15)*17;b=((c>>4)&15)*17;a=(c&15)*17
    }else{
      r=c>>11;g=(c>>5)&63;b=c&31
      r=r*8+(r>>2);g=g*4+(g>>4);b=b*8+(b>>2)
      a=(r*73+g*155+b*28)>>8
    }
    store<i32>(into+4*i,r|(g<<8)|(b<<16)|(a<<24))
  }
}
// Pose matrices already include the camera rotation and bind transform.
// Save reciprocal depth and weighted UV for perspective-correct interpolation.
export function project(source:usize,dest:usize,count:i32,matrices:usize,
  focal:f32,cx:f32,cy:f32,near:f32,lighting:f32):void{
  for(let i=0;i<count;i++,source+=40,dest+=32){
    const x=load<f32>(source),y=load<f32>(source,4),z=load<f32>(source,8)
    const nx=<f32>load<i8>(source,36),ny=<f32>load<i8>(source,37),nz=<f32>load<i8>(source,38)
    let a:f32=0,b:f32=0,d:f32=0,ex:f32=0,ey:f32=0,ez:f32=0
    for(let j=0;j<4;j++){
      const wt=load<u8>(source+j,32)
      if(!wt)continue
      const w=<f32>wt/255,m=matrices+(<usize>load<u16>(source+2*j,24)<<6)
      a+=w*transform(m,x,y,z)
      b+=w*transform(m+4,x,y,z)
      d+=w*transform(m+8,x,y,z)
      if(lighting>0){
        ex+=w*(nx*load<f32>(m)+ny*load<f32>(m,16)+nz*load<f32>(m,32))
        ey+=w*(nx*load<f32>(m,4)+ny*load<f32>(m,20)+nz*load<f32>(m,36))
        ez+=w*(nx*load<f32>(m,8)+ny*load<f32>(m,24)+nz*load<f32>(m,40))
      }
      if(wt==255)break
    }
    if(!(d>near)){store<f32>(dest,0,8);continue}
    const q:f32=1/d
    store<f32>(dest,cx+a*focal*q-.5)
    store<f32>(dest,cy-b*focal*q-.5,4)
    store<f32>(dest,q,8)
    store<f32>(dest,load<f32>(source,12)*q,12)
    store<f32>(dest,load<f32>(source,16)*q,16)
    let light:f32=1
    if(lighting>0){
      const norm=ex*ex+ey*ey+ez*ez
      if(norm>0){
        const diffuse=max<f32>(0,(-.38*ex+.62*ey-.68*ez)/Mathf.sqrt(norm))
        light=1+lighting*(.36*diffuse-.19)
      }
    }
    const color=load<i32>(source,20)
    store<i32>(dest,color,20)
    store<f32>(dest,light,24)
  }
}
@inline function sample(c:i32,a:i32,b:i32,d:i32,fx:f32,fy:f32):i32{
  const top=<f32>(c&255)+fx*<f32>((a&255)-(c&255))
  const bottom=<f32>(b&255)+fx*<f32>((d&255)-(b&255))
  return <i32>(top+fy*(bottom-top)+.5)
}
@inline function blend(c:i32,a:i32,b:i32,d:i32,fx:f32,fy:f32):i32{
  return sample(c,a,b,d,fx,fy)|(sample(c>>8,a>>8,b>>8,d>>8,fx,fy)<<8)|
    (sample(c>>16,a>>16,b>>16,d>>16,fx,fy)<<16)|(sample(c>>24,a>>24,b>>24,d>>24,fx,fy)<<24)
}
@inline function channel(c:i32,a:i32,b:i32,u:f32,v:f32):f32 {
  return <f32>(c&255)+u*<f32>((a&255)-(c&255))+v*<f32>((b&255)-(c&255))
}
export function raster(image:usize,depth:usize,width:i32,height:i32,
  data:usize,indices:usize,count:i32,texture:usize,tw:i32,th:i32,sw:i32,sh:i32,
  cutoff:i32,smooth:i32,mono:i32):i32 {
  let drawn=0
  for(let i=0;i<count;i++,indices+=12){
    const a=data+(load<u32>(indices)<<5),b=data+(load<u32>(indices,4)<<5),c=data+(load<u32>(indices,8)<<5)
    const az=load<f32>(a,8),bz=load<f32>(b,8),cz=load<f32>(c,8)
    if(!(az>0&&bz>0&&cz>0))continue
    const x=load<f32>(a),y=load<f32>(a,4),bx=load<f32>(b),by=load<f32>(b,4),cx=load<f32>(c),cy=load<f32>(c,4)
    const x1=bx-x,y1=by-y,x2=cx-x,y2=cy-y
    const det=x1*y2-x2*y1
    if(!(abs<f32>(det)>1e-8))continue
    const left=<i32>Mathf.ceil(max<f32>(0,min(x,min(bx,cx))))
    const right=<i32>Mathf.floor(min<f32>(<f32>(width-1),max(x,max(bx,cx))))
    const top=<i32>Mathf.ceil(max<f32>(0,min(y,min(by,cy))))
    const bottom=<i32>Mathf.floor(min<f32>(<f32>(height-1),max(y,max(by,cy))))
    if(left>right||top>bottom)continue
    const ux=y2/det,uy=-x2/det,vx=-y1/det,vy=x1/det
    const first=<f32>left-x
    const ca=load<i32>(a,20),cb=load<i32>(b,20),cc=load<i32>(c,20)
    const la=load<f32>(a,24),lb=load<f32>(b,24),lc=load<f32>(c,24)
    drawn++
    for(let py=top;py<=bottom;py++){
      const row=<f32>py-y
      let u=ux*first+uy*row,v=vx*first+vy*row,at=<usize>((py*width+left)*4)
      for(let px=left;px<=right;px++,u+=ux,v+=vx,at+=4){
        if(u<-.00001||v<-.00001||u+v>1.00001)continue
        const w:f32=1-u-v,q=w*az+u*bz+v*cz
        if(q<=load<f32>(depth+at))continue
        let color:i32=-1
        if(texture){
          const s=wrap((w*load<f32>(a,12)+u*load<f32>(b,12)+v*load<f32>(c,12))/q,sw)
          const t=wrap((w*load<f32>(a,16)+u*load<f32>(b,16)+v*load<f32>(c,16))/q,sh)
          if(smooth){
            const tx=min<f32>(<f32>(tw-1),max<f32>(0,s*<f32>tw-.5)),ty=min<f32>(<f32>(th-1),max<f32>(0,t*<f32>th-.5))
            const ix=<i32>tx,iy=<i32>ty
            const p=texture+4*(iy*tw+ix),dx=ix+1<tw?4:0,dy=iy+1<th?tw*4:0
            color=blend(load<i32>(p),load<i32>(p+dx),load<i32>(p+dy),load<i32>(p+dx+dy),tx-<f32>ix,ty-<f32>iy)
          }else{
            const ix=min(tw-1,<i32>(s*<f32>tw)),iy=min(th-1,<i32>(t*<f32>th))
            color=load<i32>(texture+4*(iy*tw+ix))
          }
        }
        if(cutoff&&<f32>(color>>>24)*channel(ca>>24,cb>>24,cc>>24,u,v)< <f32>cutoff*255)continue
        const light=(w*la+u*lb+v*lc)/255
        const r=shade(color,light*channel(ca,cb,cc,u,v))
        const g=shade(color>>8,light*channel(ca>>8,cb>>8,cc>>8,u,v))
        const blue=shade(color>>16,light*channel(ca>>16,cb>>16,cc>>16,u,v))
        const value=mono?min(255,22+((r*73+g*155+blue*28)>>8))<<8:r|(g<<8)|(blue<<16)
        store<i32>(image+at,value|<i32>0xff000000)
        store<f32>(depth+at,q)
      }
    }
  }
  return drawn
}

// Nearest, single-green rendering for opaque, untinted, normalized UVs.
// A triangle intersects each row in at most one span. Interpolate 1/z,
// u/z, v/z and lighting on that span and fetch the precomputed luma.
export function monoRows(image:usize,depth:usize,width:i32,height:i32,
  data:usize,indices:usize,count:i32,texture:usize,tw:i32,th:i32,cull:i32):i32 {
  let drawn=0
  for(let i=0;i<count;i++,indices+=12){
    let a=data+(load<u32>(indices)<<5),b=data+(load<u32>(indices,4)<<5),c=data+(load<u32>(indices,8)<<5)
    let sign:i32=1
    if(load<f32>(a,4)>load<f32>(b,4)){const t=a;a=b;b=t;sign=-sign}
    if(load<f32>(b,4)>load<f32>(c,4)){const t=b;b=c;c=t;sign=-sign}
    if(load<f32>(a,4)>load<f32>(b,4)){const t=a;a=b;b=t;sign=-sign}
    const x=load<f32>(a),y=load<f32>(a,4),bx=load<f32>(b),by=load<f32>(b,4),cx=load<f32>(c),cy=load<f32>(c,4)
    const x1=bx-x,y1=by-y,x2=cx-x,y2=cy-y
    const det=x1*y2-x2*y1
    if(!(abs<f32>(det)>1e-8)||y2<=0||(cull!=0&&det*<f32>sign>=0))continue
    const first=<i32>Mathf.ceil(max<f32>(0,y))
    const last=<i32>Mathf.floor(min<f32>(<f32>(height-1),cy))
    if(first>last)continue
    const z=load<f32>(a,8),bz=load<f32>(b,8),cz=load<f32>(c,8)
    if(!(z>0&&bz>0&&cz>0))continue
    const dx=x2/y2,top=y1>0?x1/y1:<f32>0,bottom=cy>by?(cx-bx)/(cy-by):<f32>0
    const u=load<f32>(a,12)*<f32>tw,bu=load<f32>(b,12)*<f32>tw,cu=load<f32>(c,12)*<f32>tw
    const v=load<f32>(a,16)*<f32>th,bv=load<f32>(b,16)*<f32>th,cv=load<f32>(c,16)*<f32>th
    const l=load<f32>(a,24),bl=load<f32>(b,24),cl=load<f32>(c,24)
    const f=y2/det,g=-y1/det
    const qx=f*(bz-z)+g*(cz-z),ux=f*(bu-u)+g*(cu-u),vx=f*(bv-v)+g*(cv-v),lx=f*(bl-l)+g*(cl-l)
    drawn++
    for(let row=first;row<=last;row++){
      const py=<f32>row
      const along=(py-y)/y2
      const p=x+dx*(py-y),r=py<by?x+top*(py-y):bx+bottom*(py-by)
      const start=<i32>Mathf.ceil(max<f32>(0,min(p,r)-.0001))
      const end=<i32>Mathf.floor(min<f32>(<f32>(width-1),max(p,r)+.0001))
      if(start>end)continue
      const offset=<f32>start-p
      let q=z+along*(cz-z)+offset*qx,tu=u+along*(cu-u)+offset*ux,tv=v+along*(cv-v)+offset*vx
      let light=l+along*(cl-l)+offset*lx
      let at=<usize>(row*width+start)*4
      const stop=at+(<usize>(end-start)<<2)
      for(;at<=stop;at+=4,q+=qx,tu+=ux,tv+=vx,light+=lx){
        if(q<=load<f32>(depth+at))continue
        const xTex=min(tw-1,max(0,<i32>(tu/q))),yTex=min(th-1,max(0,<i32>(tv/q)))
        const gray=load<u8>(texture+4*(yTex*tw+xTex),3)
        const value=min(255,22+<i32>(<f32>gray*light+.5))
        store<i32>(image+at,(value<<8)|<i32>0xff000000)
        store<f32>(depth+at,q)
      }
    }
  }
  return drawn
}
