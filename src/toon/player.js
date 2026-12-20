import {nativePaint} from './native.js'
import {createAssembly,createScene} from '../index.js'
import {motion} from './motion.js'
import {createPaint} from './paint.js'
export function createToonPlayer(data,{width=480,height=352,cx,cy,backend='auto',visibility='depth'}={}){
  if(data?.format!=='chuzhao3d/toon-1')throw new Error('Expected an ellipsoid rig')
  const count=data.slots.length,chosen=data.look??'grain'
  if(count<1||count>1024||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||
    width<=0||height<=0||width*height>4194304)throw new Error('Invalid toon dimensions')
  const styles=['plain','grain']
  if(data.maps.length&&visibility!=='depth')throw new Error('Surface colours require depth')
  if(!['auto','js','wasm'].includes(backend)||!['depth','contour','painter'].includes(visibility))throw new Error('Invalid toon backend or visibility')
  const options={width,height,cx,cy,backend,visibility,capacity:count>144?1024:144}
  let scene,native
  let assembly=createAssembly(data.model),rig=motion(data,assembly)
  const opaque=visibility==='depth'&&rig.parts.every(p=>p.opacity===1&&!p.hasMarks)
  if(opaque&&backend!=='js'){
    try{native=nativePaint(data,rig.parts,options)}
    catch(e){if(backend==='wasm'||!(e instanceof ReferenceError||e.name==='CompileError'||e.name==='LinkError'||e.name==='RuntimeError'))throw e}
  }
  const activeGroups=assembly.models.filter(m=>m.count).length
  let work,paint
  const clips=data.clips.map(({name,duration})=>({name,duration}))
  function draw(ctx,{camera,clip=-1,time=0,loop=true,detail=chosen,clear=false,mono=false}={}){
    if(!rig)throw new Error('Player disposed')
    if(detail===true)detail='grain'
    if(detail===false)detail='plain'
    if(!styles.includes(detail))throw new Error('Unknown surface style')
    if(typeof clip==='string'){
      clip=clips.findIndex(c=>c.name===clip)
      if(clip<0)throw new Error('Unknown animation')
    }
    if(!Number.isInteger(clip)||clip< -1||clip>=clips.length||!Number.isFinite(time))throw new Error('Invalid animation seek')
    const models=assembly.models
    const mapped=detail!=='plain'&&data.maps.length>0
    const direct=opaque&&!!ctx.putImageData&&!!(clear?ctx.createImageData:ctx.getImageData)
    const matrices=rig.sample(clip,time,loop,!direct||!native)
    if(direct&&native){
      const drawn=native.draw(ctx,camera,matrices,mapped,clear,mono)
      return {backend:'wasm',visibility,quality:'gloss',fallback:null,submitted:count,
        drawn,culled:count-drawn,packed:0}
    }
    scene??=createScene(options)
    if(!direct&&clear)ctx.clearRect(0,0,width,height)
    const stats=direct?null:scene.draw(ctx,camera,models,'gloss')
    if(!direct&&!mapped)return stats
    if(!direct&&(!ctx.getImageData||!ctx.putImageData))throw new Error('Surface colours require Canvas pixel access')
    work??=new Float64Array(16+22*count)
    paint??=createPaint(data,rig.parts,width,height)
    const n=scene.projectEllipsoids(camera,models,work)
    const drawn=paint(ctx,work,n,matrices,mapped,direct,clear&&direct,mono)
    if(stats)return stats
    const fallback=scene.backend==='js'?(backend==='js'?null:'unavailable'):activeGroups>8?'groups':null
    return {backend:fallback?'js':scene.backend,visibility,quality:'gloss',fallback,submitted:count,
      drawn,culled:count-drawn,packed:0}
  }
  function dispose(){
    scene?.dispose()
    data=scene=native=paint=work=rig=assembly=null
  }
  return Object.freeze({draw,dispose,clips:Object.freeze(clips),styles:Object.freeze(styles),get disposed(){return !rig},get workspaceBytes(){return native?.bytes||0}})
}
