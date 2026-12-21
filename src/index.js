import { createDepth, footprint } from './depth.js'
import { viewport, makeView } from './camera.js'
import { Model } from './model.js'
import { createKernel, compileJS, projectJS } from './kernel.js'
import { paint, prepareAxes, kit, lit, makeSwatches, flatPaint, identity } from './paint.js'
import { detail } from './surface.js'
import { clock, qualityBudget } from './quality.js'

export { createAssembly } from './assembly.js'
export { createModel } from './model.js'
export { material } from './paint.js'
export { lerpCamera } from './camera.js'
export { createSpring, ease, sampleTrack } from './motion.js'

// Some glasses hosts retain a released Wasm instance until the entire page
// goes away. Keep at most one idle one-page projector and two small depth
// workspaces. A checked-out buffer cannot be observed by a second scene.
let idleKernel = null
const idleDepth = [null,null]
export function clearSceneCache() {
  idleKernel = idleDepth[0] = idleDepth[1] = null
}

export function createScene(options = {}) {
  const screen = viewport(options)
  const requested = options.backend ?? 'auto'
  const defaultQuality = options.quality ?? 'gloss'
  const visibility = options.visibility ?? 'depth'
  if (!['depth','contour','painter'].includes(visibility)) throw new RangeError('Expected depth, contour or painter')
  if (!['gloss','flat','auto'].includes(defaultQuality)) throw new RangeError('Expected gloss, flat or auto')
  const targetFPS = options.targetFPS ?? (visibility==='depth' ? 25 : visibility==='contour' ? 40 : 60)
  if (!Number.isFinite(targetFPS) || targetFPS<1 || targetFPS>240) throw new RangeError('Expected 1–240 FPS')
  const approximate = visibility === 'contour'
  const slot = approximate ? 1 : 0
  const capacity = options.capacity ?? 144
  if (capacity!==144 && capacity!==1024) throw new RangeError('Expected a frame capacity of 144 or 1024')
  const reuse = capacity===144 && options.reuse !== false && screen.width<=480 && screen.height<=352
  let kernel
  if (reuse && idleKernel && (requested==='wasm' || requested==='auto')) {
    kernel=idleKernel
    idleKernel=null
  } else kernel=createKernel(requested,capacity===1024)
  function acquireDepth() {
    const entry=reuse && idleDepth[slot]
    if (entry && entry.w===screen.width && entry.h===screen.height) {
      idleDepth[slot]=null
      return entry.buffer
    }
    return createDepth(screen,true,approximate,kernel.capacity)
  }
  let swatches=options.materialCache===false || !kernel ? null : makeSwatches()
  function getMaterialCacheStats() { return swatches ? swatches.stats() : null }
  let busy = false, nativeDepth, jsDepth, disposed = false, budget
  function resetQuality() {
    if (busy) throw new Error('Cannot reset quality during a frame')
    if (disposed) throw new Error('Scene disposed')
    budget = undefined
  }
  function dispose() {
    if (busy) throw new Error('Cannot dispose during a frame')
    if (disposed) return
    if (reuse && kernel) {
      if (!idleKernel) idleKernel=kernel
      if (nativeDepth) idleDepth[slot]={w:screen.width,h:screen.height,buffer:nativeDepth}
    }
    kernel = nativeDepth = jsDepth = null
    swatches?.dispose()
    swatches = budget = null
    disposed = true
  }
  function project(camera, points) {
    if (disposed) throw new Error('Scene disposed')
    if (!Array.isArray(points)) throw new TypeError('Expected an array of world points')
    const view = makeView(camera,screen)
    return kernel && !busy ? kernel.project(view,points) : projectJS(view,points)
  }
  // Public packed surface projection. The caller owns the output, so a later
  // frame and a recycled scene never expose or overwrite private kernel memory.
  function projectEllipsoids(camera,models,out) {
    if (disposed || busy) throw new Error(disposed?'Scene disposed':'Scene is drawing')
    if (!Array.isArray(models) || !models.every(m=>m instanceof Model)) throw new TypeError('Expected an array of models')
    const count=models.reduce((n,m)=>n+m.count,0)
    if (!(out instanceof Float64Array) || out.length<16+22*count) throw new RangeError('Expected 16 + 22 doubles per part collection')
    const v=makeView(camera,screen)
    out.set(v.C,0);out.set(v.f,3);out.set(v.r,6);out.set(v.u,9)
    out[12]=v.focal;out[13]=v.cx;out[14]=v.cy;out[15]=v.near
    const wasm=kernel && count<=kernel.capacity && models.filter(m=>m.count).length<=kernel.groupLimit
    const f=wasm?kernel.compile(v,models,true,true):compileJS(v,models,count,true)
    const b=f.data
    let n=0
    for(let j=0;j<f.size;j++){
      const i=b[f.order+j]
      if(i<0)continue
      const src=f.projected+16*i, dst=16+22*n
      out[dst]=i
      if(wasm){
        out[dst+1]=b[src];out[dst+2]=b[src+1]
        for(let k=0;k<7;k++)out[dst+3+k]=b[f.paint+7*i+k]
        for(let k=0;k<12;k++)out[dst+10+k]=b[f.commands+16*i+k]
      }else{
        const e=f.shapes[i],conic=footprint(v,e,b,src)
        if(!conic)continue
        for(let k=0;k<9;k++)out[dst+1+k]=conic[k]
        out.set(e.c,dst+10);out.set(e.F,dst+13);out.set(e.U,dst+16);out.set(e.S,dst+19)
      }
      n++
    }
    return n
  }
  function draw(ctx, camera, models, quality = defaultQuality) {
    if (disposed) throw new Error('Scene disposed')
    if (busy) throw new Error('Do not draw recursively on the same scene')
    if (quality !== 'flat' && quality !== 'gloss' && quality !== 'auto') throw new RangeError('Expected gloss, flat or auto')
    if (!Array.isArray(models)) throw new TypeError('Expected an array of models')
    if (!ctx || typeof ctx.ellipse !== 'function') throw new TypeError('Canvas 2D with ellipse() required')
    const flat = quality === 'flat' || typeof ctx.createRadialGradient !== 'function'
    const auto = quality === 'auto' && !flat
    const start = auto ? clock() : 0
    if (!auto) budget = undefined
    else if (!budget) budget = qualityBudget(targetFPS)
    const level = auto ? budget.levelAt(start) : 0
    const v = makeView(camera,screen)
    const parts=[]
    let groups=0,count=0,hasTransparency=false
    for(let i=0;i<models.length;i++){
      const m=models[i]
      if(!(m instanceof Model))throw new TypeError('Expected createModel() instances')
      const items=m.items
      if(items.length)groups++
      for(let k=0;k<items.length;k++){
        const part=items[k]
        if(visibility!=='painter' && part.material.opacity<1)hasTransparency=true
        parts[count++]=part
      }
    }
    if (visibility !== 'painter' && kernel && !nativeDepth && count<=kernel.capacity && groups<=kernel.groupLimit) {
      try { nativeDepth = acquireDepth() }
      catch (err) {
        if (requested === 'wasm') throw err
        kernel = null
      }
    }
    const reason = !kernel ? (requested === 'js' ? null : 'unavailable')
      : groups > kernel.groupLimit ? 'groups' : count > kernel.capacity ? 'parts' : null
    const wasm = kernel && !reason
    // Choose one backend for the whole frame before the first canvas command.
    let depth = null
    if (visibility !== 'painter') {
      if (wasm) {
        depth = nativeDepth
      } else {
        if (!jsDepth) jsDepth = createDepth(screen,false,approximate)
        depth = jsDepth
      }
      if(!depth.block)depth.clear()
    }
    const f = wasm ? kernel.compile(v,models,flat,depth) : compileJS(v,models,count,depth)
    const b = f.data
    // Blended surfaces read the opaque depth buffer but must never seal it.
    // Their mutual order remains the stable back-to-front model order.
    let reordered
    if (depth && hasTransparency) {
      const solid = [], blended = []
      for (let j=0; j<f.size; j++) {
        const i = b[f.order+j]
        if (i>=0) (parts[i].material.opacity===1 ? solid : blended).push(i)
      }
      reordered = solid.concat(blended)
    }
    let drawn = 0, packed = 0, simplified = 0, pos = f.paint
    ctx.save()
    busy = true
    try {
      identity(ctx)
      ctx.lineJoin = 'round'
      // prepare() can compact an off-screen command to a negative sentinel.
      // The transparency pass skips those entries, shortening the list.
      const colors=wasm && !flat && typeof ctx.resetTransform==='function' && kit(ctx)
      const atlas=colors && swatches && typeof ctx.drawImage==='function' ? swatches : null
      if (atlas) atlas.begin()
      const orderLength=reordered?reordered.length:f.size
      const block=depth && depth.block
      let endBlock=0, verify=false
      for (let j=0; j<orderLength; j++) {
        const span = f.packed ? b[f.bands+j] : 0
        if (span) {
          const end = j+span
          for (; j<end; j++, pos+=12) {
            const part = parts[b[f.order+j]]
            flatPaint(ctx,part.material,b[pos],b[pos+1],b[pos+2],b[pos+3],b[pos+4],b[pos+10],b[pos+11])
          }
          drawn += span; packed += span; j--
          continue
        }
        const i = reordered ? reordered[j] : b[f.order+j]
        if(block){
          if(j===endBlock){
            endBlock=block.batch(j,reordered,orderLength,parts,f,1/v.near)
            verify=false
          }else if(verify && i>=0 && block.changed(j,parts[i].material)){
            // Rebuild just the depth state. Never repeat Canvas calls or user
            // callbacks, and retain the original opacity of earlier parts.
            endBlock=0
            do endBlock=block.batch(endBlock,reordered,orderLength,parts,f,1/v.near,j)
            while(endBlock<=j)
            verify=false
          }
        }
        if (i < 0 || parts[i].material.opacity===0) continue
        const part = parts[i]
        const at = f.projected+16*i
        let spans = -1
        if (block){
          spans=block.select(j)
          if(spans===0)continue
        }else if (depth) {
          const pad = 1.5+.64*part.material.lineWidth
          const solid = part.material.opacity===1 ? 1 : 0
          const coeff = footprint(v,f.shapes[i],b,at)
          if (!coeff) continue
          spans = depth.raster(...coeff,pad,solid)
          if (spans < -1) throw new RangeError('Depth clip buffer exhausted')
          if (spans===0) continue
          prepareAxes(b,at)
        } else if (wasm && flat && part.surface) {
          prepareAxes(b,at)
        }
        if (spans>0 || (depth && part.surface)) ctx.save()
        try {
          if (spans>0) depth.clip(ctx,spans,b,at,part.material)
          // Keep decals, translucent layers and large silhouettes intact.
          // Geometry, depth, animation and clipping never change tier.
          if (level && !part.surface && part.material.opacity===1 && b[at+10] < 12*level) {
            flatPaint(ctx,part.material,b[at],b[at+1],b[at+10],b[at+11],b[at+12],b[at+9],part.material.lineWidth*.8*b[at+15])
            simplified++
          } else if(colors && part.material.opacity===1)lit(ctx,colors,part.material,b,at,atlas)
          else paint(ctx,part.material,b,at,flat,!!wasm && !flat)
          if (part.surface) {
            if (depth) {
              if (wasm && !flat) ctx.setTransform(b[at+8],b[at+13],0,b[at+14],b[at],b[at+1])
              else ctx.setTransform(b[at+4],b[at+5],0,b[at+6],b[at],b[at+1])
              ctx.beginPath(); ctx.arc(0,0,1,0,Math.PI*2); ctx.clip()
              identity(ctx)
            }
            detail(ctx,v,f,i,part.surface)
            verify=true
          }
          drawn++
        } finally {
          if (spans>0 || (depth && part.surface)) ctx.restore()
        }
      }
    } finally {
      busy = false
      ctx.restore()
    }
    const stats = { backend: wasm ? 'wasm' : 'js', fallback: reason, visibility, quality: flat ? 'flat' : quality,
      submitted: count, drawn, culled: count-drawn, packed }
    if (auto) {
      const end = clock()
      budget.finish(start,end)
      stats.auto = {targetFPS,level:level===0?'full':level===1?'balanced':'economy',
        simplified, drawMs:Math.max(0,end-start)}
    }
    return stats
  }
  return Object.freeze({ visibility, dispose, resetQuality, getMaterialCacheStats,
    get disposed() { return disposed }, get backend() { return kernel ? 'wasm' : 'js' },
    draw, project, projectEllipsoids })
}

export { createToonPlayer } from './toon/player.js'
