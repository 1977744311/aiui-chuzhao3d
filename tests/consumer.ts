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
