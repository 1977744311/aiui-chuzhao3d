import { sampleTrack } from '../aiui/chuzhao3d.js'
import { studio, tau, dot } from './kit.js'

export function createFox(mono = false) {
  const {models, group, ball, bar, enamel, color, cream, gold} = studio(mono)
  const orange = enamel('#ffda84','#ff832d','#bb3022','#ff7d34',.58,'#bf4820')
  const bark = enamel('#bc7657','#613741','#291836','#824645',.2,'#512b38')
  const pink = enamel('#ffe8ae','#ffa58c','#e5504e','#ffd58c',.41,'#ca4c44')
  const scarf = enamel('#9ef5c0','#23ae88','#0c4960','#4eded1',.34,'#145763')
  const black = color('#301a2b',.01), white = color('#fffdeb',1)
  const torso = group(), head = group(), feet = group(), tail = group(), collar = group()
  let blink = 1
  const eye = c => {
    dot(c,0,0,8.5,11.5*blink,black)
    if (blink>.6) {
      dot(c,0,3,5,5,color('#9a4941',.36))
      dot(c,-2,-4,3,3,white)
      dot(c,3,4.5,1.1,1.1,white)
    }
  }
  function face(s) {
    for (const side of [-1,1]) {
      s.decal(side*26,6,eye)
      s.decal(side*30,25,c=>dot(c,0,0,6,2.8,white))
      s.decal(side*45,-10,c=>dot(c,0,0,7,3.5,color('#e95138',.23)))
    }
  }
  ball(head,[0,0,0],[57,48,46],orange,{surface:face})
  for (const d of [-1,1]) {
    ball(head,[d*34,37,1],[20,33,14],bark,{tilt:23*d})
    ball(head,[d*32,35,-2],[19,30,14],orange,{tilt:23*d})
    ball(head,[d*35,41,-9],[11,18,8],pink,{tilt:25*d})
    ball(head,[d*36,-15,-14],[26,16,20],cream,{tilt:-13*d})
    ball(head,[d*16,-18,-33],[23,16,18],cream,{tilt:6*d})
    ball(torso,[d*33,-33,-20],[14,27,15],orange,{tilt:-16*d})
    ball(torso,[d*39,-51,-27],[13,14,14],bark)
    ball(feet,[d*24,-82,-9],[21,13,27],bark)
    for (let n=-1;n<=1;n++) ball(feet,[d*24+n*8,-85,-32],[4,3,5],cream)
    ball(torso,[d*28,-62,2],[21,22,25],orange)
  }
  ball(head,[0,-12,-49],[9.4,6.4,7.5],bark)
  ball(head,[0,-22,-45],[5,4,6],pink)
  ball(torso,[0,-40,0],[43,49,39],orange,{breathe:true})
  ball(torso,[0,-43,-24],[32,37,22],cream,{breathe:true})
  ball(collar,[0,-1,0],[49,12,45],scarf)
  ball(collar,[0,-8,0],[46,9,45],scarf,{tilt:-10})
  ball(collar,[0,-11,-45],[12,13,10],gold,{surface:s=>{
    s.stroke([[-30,-18],[0,-22],[30,-18]],{color:black,width:1.4})
  }})
  bar(collar,[-28,-5,-12],[-71,-37,10],12,scarf)
  bar(collar,[-33,-7,0],[-79,-17,10],10,scarf)

  // The tail pivots behind the hip, so the near side of the turn changes.
  bar(tail,[-12,-5,-7],[52,1,32],20,orange)
  ball(tail,[54,15,26],[29,41,26],orange,{tilt:39})
  ball(tail,[71,38,27],[31,40,28],orange,{tilt:13})
  ball(tail,[73,58,26],[29,31,26],cream,{tilt:-6})
  ball(tail,[67,71,25],[21,31,21],cream,{tilt:-23})
  ball(tail,[57,86,24],[10,21,12],cream,{tilt:-46})
  const track = [[0,1],[2.5,1],[2.59,.1],[2.71,1],[4,1]]
  function draw(ctx,scene,{ time=0,yaw=-23,pitch=7,roll=0,zoom=1,spread=0,quality='gloss' }={}) {
    const t=time*tau/4, k=spread, rise=Math.sin(2*t)
    blink=sampleTrack(track,time,true)
    head.setPose({position:[0,43+rise*1.3+k*65,-6],lean:5*Math.sin(t),yaw:9*Math.sin(t)})
    torso.setPose({breath:1+.01*rise,position:[0,-k*17,0]})
    collar.setPose({position:[0,12+rise+19*k,-6-46*k]})
    feet.setPose({position:[0,-k*54,0]})
    tail.setPose({position:[16+58*k,-66-8*k,15+18*k],yaw:14*Math.sin(2*t),lean:-7-7*Math.cos(2*t)})
    return scene.draw(ctx,{target:[12,10,0],yaw,pitch,roll,zoom:zoom/(1+.54*k),distance:610},models,quality)
  }
  return {models,draw}
}
