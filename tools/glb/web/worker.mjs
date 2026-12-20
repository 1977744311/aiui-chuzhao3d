import {convert} from '../convert.mjs'
onmessage=async event=>{
  try{
    const {file,options}=event.data
    const {report,asset,source,glb,comparison,validation}=await convert(file,options,step=>postMessage({step}))
    const images=[]
    for(const c of [comparison,validation]){
      images.push(await c.convertToBlob({type:'image/png'}))
      c.width=c.height=1
    }
    postMessage({report,asset,source,glb,images},[glb.buffer])
  }catch(e){postMessage({error:String(e.message||e).slice(0,230)})}
}
