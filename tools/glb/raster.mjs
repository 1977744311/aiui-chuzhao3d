// CPU triangle coverage at integer sample coordinates. Weights u,v belong
// to the second and third vertex. The caller chooses projection and depth.
export function raster(a,b,c,width,height,visit) {
  const left=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])))
  const right=Math.min(width-1,Math.floor(Math.max(a[0],b[0],c[0])))
  const top=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])))
  const bottom=Math.min(height-1,Math.floor(Math.max(a[1],b[1],c[1])))
  const x1=b[0]-a[0],y1=b[1]-a[1],x2=c[0]-a[0],y2=c[1]-a[1]
  const det=x1*y2-y1*x2
  if(Math.abs(det)<1e-12)return
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    const dx=x-a[0],dy=y-a[1]
    const u=(dx*y2-dy*x2)/det,v=(dy*x1-dx*y1)/det
    if(u>=-1e-8 && v>=-1e-8 && u+v<=1+1e-8)visit(x,y,u,v)
  }
}
