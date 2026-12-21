import { createModel, createScene, material, createSpring, lerpCamera, sampleTrack } from 'aiui-chuzhao3d'
import type { FrameStats } from 'aiui-chuzhao3d'

const scene = createScene({ width:480, height:352 })
createScene({visibility:'contour'})
// @ts-expect-error Unsupported visibility setting
createScene({visibility:'hidden'})
const ball = createModel()
const paint = material({color:'#40ff5e',opacity:.5})
const part = ball.ellipsoid({
  material:paint, radii:[25,40,50],
  surface(surface) {
    surface.decal(10,3,(ctx,scale) => ctx.fillRect(-1,-1,scale,1))
    surface.stroke([[12,2],[5,-2]],{width:2})
    surface.band(-30,{steps:60})
  }
})
ball.segment({from:[0,0,0],to:[1,3,4],radius:1,color:'#667799'})
const turn = createSpring()
export function frame(ctx:CanvasRenderingContext2D,dt:number,time:number): FrameStats {
  const a = sampleTrack([[0,0],[2,1,'io']],time)
  ball.setPose({yaw:turn.step(a*20,dt)})
  part.move([0,a,0]).paint(paint)
  return scene.draw(ctx,lerpCamera({},{pitch:12},a),[ball])
}
// @ts-expect-error two components do not define a world point
part.move([1,2])
// @ts-expect-error surface details need world-space axes
ball.ellipsoid({breathe:true,surface() {}})

import { createAssembly } from 'aiui-chuzhao3d'
const rig = createAssembly({ format:'chuzhao3d/1', groups:[
  {id:'body', parts:[
    {id:'arm', kind:'segment', from:[0,0,0], to:[10,12,9], radius:5},
    {id:'head', axes:[[1,0,0],[0,3,0],[0,0,1]], marks:[{at:[0,5],radius:2,color:'#ffee00'}]}
  ], tracks:[{channel:'yaw',keys:[[0,0],[1,30,'io']]}]}
]})
rig.group('body')?.setPose({scale:2})
rig.part('arm')?.axes([[4,0,0],[0,5,0],[0,0,2]])
rig.sample(.1).snapshot()[0].center
// @ts-expect-error half axes and radii are exclusive
ball.ellipsoid({axes:[[1,0,0],[0,3,0],[0,0,1]],radii:[1,2,3]})

import {createMeshPlayer} from '../chuzhao-mesh.js'
export function viewer(ctx:CanvasRenderingContext2D,asset:unknown) {
  const player=createMeshPlayer(asset,{width:480,height:352})
  const result=player.draw(ctx,{clip:0,time:1,mono:true,camera:{yaw:34}})
  player.render({clip:'Swim',time:0.3,loop:false})
  const pixels=player.pixels?.slice()
  player.dispose()
  return {result,pixels}
}
createScene({capacity:1024})
createScene({materialCache:false}).dispose()
// @ts-expect-error only a boolean toggles the optional material cache
createScene({materialCache:1})
// @ts-expect-error only the two Wasm layouts can be selected
createScene({capacity:256})

import {createToonPlayer} from 'aiui-chuzhao3d'
import type {ToonAsset} from 'aiui-chuzhao3d'
export function sampleToon(ctx: CanvasRenderingContext2D, data: ToonAsset): FrameStats {
  const player=createToonPlayer(data,{width:480,height:352})
  const clips=player.clips
  const result=player.draw(ctx,{clear:true,detail:'grain',clip:clips.length?0:-1,time:0,loop:false})
  const bytes:number=player.workspaceBytes
  if(bytes>0)player.draw(ctx,{detail:'plain',mono:true})
  // @ts-expect-error unsupported style must not be accepted
  player.draw(ctx,{detail:'custom'})
  player.dispose()
  return result
}

export function autoFrame(ctx: CanvasRenderingContext2D) {
  const adaptive = createScene({quality:'auto',targetFPS:25,visibility:'depth'})
  const observation = adaptive.draw(ctx,{},[ball],'auto')
  const tier: 'full' | 'balanced' | 'economy' | undefined = observation.auto?.level
  const resident: number | undefined = adaptive.getMaterialCacheStats()?.entries
  adaptive.resetQuality()
  adaptive.dispose()
  return {tier,resident}
}
// @ts-expect-error invalid target
createScene({quality:'auto',targetFPS:'60'})
// @ts-expect-error an observed detail level is not an input quality
createScene({quality:'economy'})
