// The large queue changes constants and offsets, but shares nearly all of
// surface.ts with the normal build. Write common spans just once. A full
// round trip at build time catches any variation in the compiler output.
export function packFrame(base,wide){
  const dictionary=new Map()
  for(let i=base.length-6;i>=0;i--)dictionary.set(base.readUIntBE(i,6),i)
  const codes=[]
  for(let k=0;k<wide.length;){
    const start=k+6<=wide.length?dictionary.get(wide.readUIntBE(k,6)):undefined
    if(start===undefined){codes.push(-wide[k++]-1);continue}
    let n=6
    while(k+n<wide.length&&start+n<base.length&&wide[k+n]===base[start+n])n++
    codes.push(start,n)
    k+=n
  }
  function restore(bytes,recipe,length) {
    const output=new Uint8Array(length)
    let offset=0
    for(let i=0;i<recipe.length;i++){
      const start=recipe[i]
      if(start<0){output[offset++]=-start-1;continue}
      const n=recipe[++i]
      output.set(bytes.subarray(start,start+n),offset)
      offset+=n
    }
    return output
  }
  if(!wide.equals(restore(base,codes,wide.length)))throw new Error('Extended kernel output differs')
  return restore.toString()+'\nexport function extendedBytes(){return restore(bytes,'+JSON.stringify(codes)+','+wide.length+')}'
}
