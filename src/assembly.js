// Tiny runtime for resolved files. Editing, contact analysis and mesh fitting
// live in desktop tools. Never evaluate source text or load remote resources.
import { createModel } from './model.js'
import { number } from './camera.js'
import { sampleTrack } from './motion.js'
import { world } from './geometry.js'

function paintMarks(marks) {
  const details = marks.map(m => {
    if (!Array.isArray(m.at) || m.at.length !== 2) throw new TypeError('Mark requires [azimuth,elevation]')
    const az = number(m.at[0],'azimuth'), el = number(m.at[1],'elevation')
    if (Math.abs(el)>=90) throw new RangeError('Mark elevation must be between -90 and 90')
    const radius = number(m.radius,'mark radius',0)
    if (typeof m.color!=='string'||!/^#[0-9a-f]{6}$/i.test(m.color)) throw new TypeError('Expected #rrggbb mark')
    const color=m.color
    const ry=number(m.radiusY??radius,'mark radiusY',0)
    const angle=number(m.tilt??0,'mark tilt')*Math.PI/180
    const offset=m.offset??[0,0]
    if(!Array.isArray(offset)||offset.length!==2)throw new TypeError('Mark offset requires two values')
    const x=number(offset[0],'offset x'),y=number(offset[1],'offset y')
    if(m.arc!==undefined&&(!Array.isArray(m.arc)||m.arc.length!==2||!m.arc.every(Number.isFinite)))throw new Error('Expected arc start and end in degrees')
    const arc=m.arc?.slice(),width=number(m.width??1,'mark stroke width',0)
    if(m.text!==undefined&&(typeof m.text!=='string'||m.text.length>64))throw new Error('Invalid mark label')
    const text=m.text
    return surface => surface.decal(az,el,c=>{
      c.beginPath()
      if(text!==undefined){
        c.font='bold '+radius+'px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(text,x,y)
      }else if(arc){
        c.ellipse(x,y,radius,ry,angle,arc[0]*Math.PI/180,arc[1]*Math.PI/180)
        c.lineWidth=width;c.lineCap='round';c.strokeStyle=color;c.stroke()
      }else{
        if(radius===ry)c.arc(x,y,radius,0,Math.PI*2)
        else c.ellipse(x,y,radius,ry,angle,0,Math.PI*2)
        c.fillStyle=color;c.fill()
      }
    })
  })
  return s => { for (const draw of details) draw(s) }
}
const easing=['lin','io','in','out','step','snap','back','soft','whip']
const channels=['x','y','z','yaw','lean','spin','scale','breath']

function record(dict,id,value) {
  if (typeof id!=='string'||!id.trim()||dict.has(id)) throw new Error('Invalid or duplicate id '+id)
  dict.set(id,value)
  return value
}

export function createAssembly(asset) {
  if (!asset || asset.format!=='chuzhao3d/1' || !Array.isArray(asset.groups)) throw new TypeError('Expected a chuzhao3d/1 asset')
  const groups=new Map(), parts=new Map(), models=[], actions=[]
  for (const entry of asset.groups) {
    const model=record(groups,entry.id,createModel(entry.pose))
    models.push(model)
    for (const spec of entry.parts) {
      if (spec.surface!=null) throw new TypeError('Use marks in data assets')
      const opt=spec.marks?.length ? {...spec,surface:paintMarks(spec.marks)} : spec
      const kind=spec.kind || 'ellipsoid'
      if (kind!=='ellipsoid' && kind!=='segment') throw new TypeError('Unknown geometry '+kind)
      record(parts, spec.id, kind==='segment' ? model.segment(opt) : model.ellipsoid(opt))
    }
    const tracks=entry.tracks
    if (!tracks || !tracks.length) continue
    const used=new Set()
    const curves=tracks.map(({channel,keys,loop=false})=>{
      if (!channels.includes(channel)||used.has(channel)) throw new Error('Invalid or duplicate channel '+channel)
      used.add(channel)
      if (typeof loop!=='boolean') throw new TypeError('Track loop must be boolean')
      const curve=keys.map(key=>{
        if (!Array.isArray(key)||key.length<2||key.length>3||(key[2]!==undefined&&!easing.includes(key[2]))) throw new TypeError('Invalid keyframe')
        if ((channel==='scale'||channel==='breath') && !(key[1]>0)) throw new RangeError('Expected positive '+channel)
        return key.slice()
      })
      sampleTrack(curve,0,loop)
      return {channel,curve,loop}
    })
    actions.push(t=>{
      const pose={},position=(model.pose.position || [0,0,0]).slice()
      for (const {channel,curve,loop} of curves) {
        const value=sampleTrack(curve,t,loop)
        const index=channels.indexOf(channel)
        if (index<3) position[index]=value
        else pose[channel]=value
      }
      pose.position=position
      model.setPose(pose)
    })
  }
  function sample(seconds) {
    number(seconds,'seconds')
    for (const apply of actions) apply(seconds)
    return assembly
  }
  // A detached world-space snapshot for the editor and offline exporters.
  function snapshot() {
    const names = new Map()
    for (const [id,model] of groups) names.set(model,id)
    return Array.from(parts, ([id,part])=>{
      const { c,F,U,S }=world(part.model,part)
      return {id,group:names.get(part.model),center:c,axes:[F,U,S],
        color:part.material.tone[1],opacity:part.material.opacity,hasMarks:!!part.surface}
    })
  }
  const assembly = Object.freeze({
    models:Object.freeze(models),
    group:id=>groups.get(id),
    part:id=>parts.get(id),
    sample,snapshot,
    draw(ctx,scene,camera,seconds=0,quality) {
      sample(seconds)
      return scene.draw(ctx,camera,models,quality)
    }
  })
  return sample(0)
}
