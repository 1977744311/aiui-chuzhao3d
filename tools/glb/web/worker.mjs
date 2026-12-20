import {convert,needsSurface} from '../convert.mjs'
import {exportToon} from '../toon/export.mjs'
import {openGLB} from '../input.mjs'
import {convertMesh} from '../mesh/convert.mjs'
onmessage=async event=>{
  try{
    const {file,options,route}=event.data
    if(route==='export'){
      const {bytes,info}=await exportToon(event.data.asset,options)
      postMessage({bytes,info},[bytes.buffer])
      return
    }
    const progress=step=>postMessage({step})
    progress('read')
    const opened=await openGLB(file)
    const mesh=route==='mesh'
    const toon=route==='toon'||route==='auto'&&needsSurface(opened)
    const {report,asset,source,glb,comparison,validation,toon:rig}=await (mesh?convertMesh:convert)(file,{...options,toon},progress,opened)
    const images=[]
    for(const c of [comparison,validation]){
      if(!c){images.push(null);continue}
      images.push(await c.convertToBlob({type:'image/png'}))
      c.width=c.height=1
    }
    postMessage({mesh,toon,report,asset:rig||asset,source,glb,images},[glb.buffer])
  }catch(e){postMessage({error:String(e.message||e).slice(0,230)})}
}
