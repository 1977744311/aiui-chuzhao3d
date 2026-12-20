// Change only descriptive GLB metadata. In particular, keep accessors, vertex
// buffers, node numbers, skin links, animation channels and ordering intact.
export function renameGLB(bytes){
  const data=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(data.toString('ascii',0,4)!=='glTF'||data.readUInt32LE(4)!==2||
    data.readUInt32LE(8)!==data.length||data.toString('ascii',16,20)!=='JSON')throw new Error('Expected GLB 2')
  const end=20+data.readUInt32LE(12),json=JSON.parse(data.toString('utf8',20,end))
  let renamed=0
  for(const list of [json.scenes,json.nodes,json.meshes,json.skins,json.animations,json.materials,json.textures,json.images])
    for(const [i,item] of (list||[]).entries()){
      // Include missing and repeated labels as well as unrelated strings.
      if(i%4===1)delete item.name
      else item.name=i%4===2?'duplicate':'匿名_'+((renamed*7919+101)%65521)
      renamed++
    }
  const text=Buffer.from(JSON.stringify(json)),padded=(text.length+3)&~3
  const out=Buffer.concat([data.subarray(0,20),text,Buffer.alloc(padded-text.length,32),data.subarray(end)])
  out.writeUInt32LE(out.length,8)
  out.writeUInt32LE(padded,12)
  return {bytes:out,renamed}
}
