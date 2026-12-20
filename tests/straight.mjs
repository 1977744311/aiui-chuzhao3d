// Remove an intermediate point only if both legs are strictly in the same
// horizontal or vertical direction. Corners, endpoints, reversals and every
// non-collinear vertex remain. No pixel tolerance is involved.
export function canonical(calls) {
  const out=[]
  for(const p of calls){
    const a=out.at(-2),b=out.at(-1)
    if(p[0]==='lineTo'&&b?.[0]==='lineTo'&&(a?.[0]==='lineTo'||a?.[0]==='moveTo')){
      const vx=b[1]-a[1],vy=b[2]-a[2],wx=p[1]-b[1],wy=p[2]-b[2]
      if((vx===0&&wx===0&&vy*wy>0)||(vy===0&&wy===0&&vx*wx>0))out.pop()
    }
    out.push(p)
  }
  return out
}
export function unpack(buf,n){
  const calls=[]
  let first=true
  for(let i=0;i<n;i++){
    const word=buf[i]
    if(word===-1){calls.push(['closePath']);first=true}
    else{
      if(word<0)throw new Error('Unexpected vertex')
      calls.push([first?'moveTo':'lineTo',word&65535,word>>>16])
      first=false
    }
  }
  return calls
}
