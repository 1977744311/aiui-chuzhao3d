import {convert} from '../convert.mjs'
import {openGLB} from '../input.mjs'
import {convertMesh} from '../mesh/convert.mjs'
import {recommendMesh} from '../mesh/reduce.mjs'
onmessage=async event=>{
  try{
    const {file,options,route}=event.data
    const progress=step=>postMessage({step})
    progress('read')
    const opened=await openGLB(file)
    const mesh=route==='mesh'||route==='auto'&&recommendMesh(opened)
    const {report,asset,source,glb,comparison,validation}=await (mesh?convertMesh:convert)(file,options,progress,opened)
    const images=[]
    for(const c of [comparison,validation]){
      if(!c){images.push(null);continue}
      images.push(await c.convertToBlob({type:'image/png'}))
      c.width=c.height=1
    }
    postMessage({mesh,report,asset,source,glb,images},[glb.buffer])
  }catch(e){postMessage({error:String(e.message||e).slice(0,230)})}
}
