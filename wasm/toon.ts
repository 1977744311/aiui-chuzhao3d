// First-hit ellipsoid rasterizer for opaque conversions. The first page is
// the existing projector's scratch space. The host owns every other range.
// Each record has 12 rest doubles, joint and field offsets, RGB and a flag.
import {COMMANDS,PROJECTED,PAINT} from './surface'
import {conic} from './prepare'
export const STRIDE:i32=120
@inline function f(base:i32,i:i32):f64 { return load<f64>(base+(i<<3)) }
@inline function cam(i:i32):f64 { return load<f64>(i<<3) }
@inline function wr(i:i32,v:f64):void { store<f64>(i<<3,v) }

function project(p:i32,w:i32,h:i32):bool {
  const m=load<i32>(p+96)
  for(let k:i32=0;k<12;k+=3){
    const x=f(p,k),y=f(p,k+1),z=f(p,k+2)
    for(let j:i32=0;j<3;j++){
      const a=3*j
      wr(COMMANDS+k+j,f(m,a)*x+f(m,a+1)*y+f(m,a+2)*z+(k==0?f(m,j+9):0.0))
    }
  }
  const dx=cam(COMMANDS)-cam(0),dy=cam(COMMANDS+1)-cam(1),dz=cam(COMMANDS+2)-cam(2)
  const z=dx*cam(3)+dy*cam(4)+dz*cam(5)
  if(z<=0)return false
  const scale=cam(12)/z
  wr(PROJECTED,cam(13)+(dx*cam(6)+dy*cam(7)+dz*cam(8))*scale)
  wr(PROJECTED+1,cam(14)-(dx*cam(9)+dy*cam(10)+dz*cam(11))*scale)
  wr(PROJECTED+3,z)
  return conic(0,PROJECTED,w,h)
}

// RGB565 fields are in rest space. Invert the similarity transform of this
// exact grain and choose its dominant normalized axis, independent of view.
@inline function coord(x:f64,n:i32):i32{
  return <i32>Math.max(0,Math.min(n-1,Math.floor((x+1)*.5*(n-1)+.5)))
}
function sample(field:i32,m:i32,base:i32,x:i32,y:i32,q:f64):i32{
  const u=(x+.5-cam(13))/cam(12),v=-(y+.5-cam(14))/cam(12)
  const X=cam(0)-f(m,9)+q*(cam(3)+u*cam(6)+v*cam(9))
  const Y=cam(1)-f(m,10)+q*(cam(4)+u*cam(7)+v*cam(10))
  const Z=cam(2)-f(m,11)+q*(cam(5)+u*cam(8)+v*cam(11))
  const scale=f(m,12)
  const a=((f(m,0)*X+f(m,3)*Y+f(m,6)*Z)*scale-f(field,0))/f(field,3)
  const b=((f(m,1)*X+f(m,4)*Y+f(m,7)*Z)*scale-f(field,1))/f(field,4)
  const c=((f(m,2)*X+f(m,5)*Y+f(m,8)*Z)*scale-f(field,2))/f(field,5)
  const ax=Math.abs(a),ay=Math.abs(b),az=Math.abs(c)
  const axis:i32=ax>ay&&ax>az?0:ay>az?1:2
  const negative=(axis==0?a:axis==1?b:c)<0
  const layer=field+48+axis*16+(negative?8:0),pixels=load<i32>(layer)
  if(!pixels)return base
  const side=load<i32>(layer+4)
  const tx=coord(axis==0?b:axis==1?c:a,side),ty=coord(axis==0?c:axis==1?a:b,side)
  const rgb=<i32>load<u16>(pixels+2*(ty*side+tx))
  const r=rgb>>11,g=(rgb>>5)&63,bl=rgb&31
  return ((r<<3)+(r>>2))|(((g<<2)+(g>>4))<<8)|(((bl<<3)+(bl>>2))<<16)
}
@inline function shade(channel:i32,ramp:i32):i32{
  return (ramp>0?ramp:0)+(channel*(255-abs<i32>(ramp))+127)/255
}
// Pure base-colour grains reuse a small lighting ramp instead of
// re-evaluating three channels on each visible pixel.
export function palette(records:i32,n:i32,offset:i32):void{
  for(let i=0;i<n;i++){
    const p=records+STRIDE*i,c=load<i32>(p+104)
    store<i32>(p+112,offset+34*4)
    for(let light=-34;light<=32;light++){
      const r=shade(c&255,light),g=shade((c>>8)&255,light),b=shade(c>>16,light)
      store<i32>(offset,0xff000000|r|(g<<8)|(b<<16))
      offset+=4
    }
  }
}
export function render(w:i32,h:i32,records:i32,n:i32,depth:i32,owners:i32,rgba:i32,flags:i32):i32{
  const size=w*h*4
  memory.fill(depth,0,size)
  if((flags&1)!=0)memory.fill(rgba,0,size)
  let left=w,top=h,right:i32=-1,bottom:i32=-1
  for(let i:i32=0;i<n;i++){
    const p=records+i*STRIDE
    store<i32>(p+108,0)
    if(!project(p,w,h))continue
    const cx=cam(PROJECTED),cy=cam(PROJECTED+1)
    const rx=cam(PAINT),ry=cam(PAINT+1),k=cam(PAINT+2),base=cam(PAINT+3)
    const gx=cam(PAINT+4),gy=cam(PAINT+5),bulge=cam(PAINT+6)
    const sx=1/rx,sy=1/ry
    const y0=<i32>Math.max(0,Math.ceil(cy-ry-.5)),y1=<i32>Math.min(h-1,Math.floor(cy+ry-.5))
    for(let y=y0;y<=y1;y++){
      const dy=y+.5-cy,mid=cx+k*dy,v=dy*sy,rem=1-v*v,half=rx*Math.sqrt(Math.max(0,rem))
      const start=<i32>Math.max(0,Math.ceil(mid-half-.5)),end=<i32>Math.min(w-1,Math.floor(mid+half-.5))
      if(end<start)continue
      left=min(left,start);right=max(right,end);top=min(top,y);bottom=max(bottom,y)
      const lightY=(v+.5)*(v+.5),limit=4*(y*w+end)
      let u=(start+.5-mid)*sx,plane=base+gx*(start+.5-cx)+gy*dy
      for(let j=4*(y*w+start);j<=limit;j+=4){
        const inv=plane+bulge*Math.sqrt(Math.max(0,rem-u*u))
        if(inv>load<f32>(depth+j)&&inv*cam(15)<=1){
          store<f32>(depth+j,<f32>inv)
          const a=u+.32
          const light=<i32>Math.floor(32.5-54*Math.min(1.22,Math.sqrt(a*a+lightY)))
          store<i32>(owners+j,i|(light<<16))
        }
        u+=sx;plane+=gx
      }
    }
  }
  let drawn:i32=0
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    const j=4*(y*w+x),z=<f64>load<f32>(depth+j)
    if(z==0)continue
    const word=load<i32>(owners+j),p=records+(word&65535)*STRIDE
    if(load<i32>(p+108)==0){store<i32>(p+108,1);drawn++}
    const field=load<i32>(p+100),base=load<i32>(p+104),ramp=word>>16
    if((!field||(flags&2)==0)&&(flags&4)==0){
      store<i32>(rgba+j,load<i32>(load<i32>(p+112)+4*ramp))
      continue
    }
    const c=field&&(flags&2)!=0?sample(field,load<i32>(p+96),base,x,y,1/z):base
    const r=shade(c&255,ramp),g=shade((c>>8)&255,ramp),b=shade((c>>16)&255,ramp)
    const rgb=(flags&4)!=0?(min(255,20+((73*r+155*g+28*b+128)>>8))<<8):r|(g<<8)|(b<<16)
    store<i32>(rgba+j,0xff000000|rgb)
  }
  return drawn
}
