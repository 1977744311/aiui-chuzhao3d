// Device stress fixture. Paint 36 opaque spheres in a fresh, non-overlapping
// palette every 36 submissions. Positions, camera and the scene pool persist.
import {createModel} from '../chuzhao3d.js'

export function createPalette() {
  const model=createModel(), parts=[]
  for(let y=0;y<6;y++) for(let x=0;x<6;x++){
    parts.push(model.ellipsoid({center:[(x-2.5)*38,(y-2.5)*38,0],radii:[11,11,11]}))
  }
  function change(index) {
    for(const [i,part] of parts.entries()){
      const id=index*parts.length+i
      // Each step has a different rendered tone and edge combination.
      const shade=64+id%192, green=64+(id*37+Math.floor(id/192))%192
      part.paint({color:'#'+(shade*65536+green*256+80).toString(16)})
    }
  }
  function draw(ctx,scene,{time}) {
    return scene.draw(ctx,{yaw:12*Math.sin(time),pitch:8},[model])
  }
  return {draw,change}
}
