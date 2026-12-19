import { studio, tau, dot } from './kit.js'

export function createPlanet(mono=false) {
  const {models,group,ball,bar,enamel,ice,blue,gold,ruby,cream,color} = studio(mono)
  const gas = enamel('#fff2b4','#ffaf63','#ae415d','#ffc48b',.6,'#ffcf91',1.7)
  const rock = enamel('#dfe2fe','#adb9f3','#525296','#c6cdfb',.46,'#d8dbff')
  const rim = enamel('#befcf9','#5be3e2','#1474a2','#8cdcea',.75,'#6cdef1',.6)
  const band = enamel('#fffadd','#ffdcaa','#eb8a38','#fff08e',.78,'#ffc277',.55)
  const globe=group(), inner=group(), outer=group()
  const moon=group(), comet=group(), probe=group()
  const swing = Array.from({length:97},(_,i) => {
    const a=i*360/96-180
    return [a,-13+4*Math.sin(a*tau/90)]
  })
  ball(globe,[0,0,0],[70,64,70],gas,{surface:s=>{
    s.band(41,{width:3,color:color('#ffedbe',.85),steps:88})
    s.band(30,{width:10,color:color('#ffce79',.72),steps:88})
    s.band(21,{width:2,color:color('#fff5d3',.97),steps:80})
    s.band(1,{width:8,color:color('#dd6461',.27),steps:88})
    s.stroke(swing,{color:color('#ffdf98',.67),width:4.5})
    s.band(-38,{color:color('#ec9764',.31),width:7,steps:72})
    s.decal(-33,5,c=>{
      dot(c,0,0,16,7.5,color('#ffd796',.84))
      dot(c,0,0,12,5,color('#d3504b',.32))
      dot(c,1,-1,7,2.3,color('#f88850',.51))
    })
  }})
  // Overlapping tangential segments make a continuous ring. A depth test
  // decides which portion belongs in front of the planet at every angle.
  const at = (r,a) => [r*Math.cos(a),0,r*Math.sin(a)]
  for (let i=0;i<48;i++) {
    const a=i*tau/48
    bar(inner,at(105,a-.105),at(105,a+.105),7.2,i%6===0?cream:band)
  }
  for (let i=0;i<44;i++) {
    const a=i*tau/44
    bar(outer,at(125,a-.091),at(125,a+.091),3.1,i%4===0?ice:rim)
  }
  function craters(s) {
    for (const [a,e,r] of [[-30,22,4],[18,7,2.5],[40,-30,3.2],[110,15,5],[-123,32,3.7],[172,-29,4]]) {
      s.decal(a,e,c=>{
        dot(c,0,0,r,r,color('#737bb1',.22))
        dot(c,.6,.6,r*.79,r*.77,color('#b7bbf0',.46))
      })
    }
  }
  ball(moon,[0,0,0],[19,19,19],rock,{surface:craters})
  ball(comet,[0,0,0],[9,9,9],ruby)
  bar(comet,[2,-1,2],[28,15,15],4.5,gold)
  bar(comet,[0,-2,1],[19,2,16],2.7,cream)
  // A tiny orbital observatory, with twin panels and a downlink dish.
  ball(probe,[0,0,0],[9.4,11,9],ice)
  ball(probe,[0,1,-6],[6,6,6],blue)
  ball(probe,[0,10,0],[4,5,4],ruby)
  for (const side of [-1,1]) {
    bar(probe,[0,0,0],[side*32,0,0],1.6,band)
    for (let j=0;j<3;j++) ball(probe,[side*(14+7*j),0,0],[4,7,2.6],blue)
  }
  function draw(ctx,scene,{time=0,yaw=-18,pitch=16,roll=0,zoom=1,spread=0,quality='gloss'}={}) {
    const t=time*tau/20,k=spread
    globe.setPose({lean:-15,yaw:time*12})
    inner.setPose({lean:-15,yaw:time*6,shift:[0,-35*k],scale:1+.1*k})
    outer.setPose({lean:-15,yaw:-time*9,shift:[0,-62*k],scale:1+.14*k})
    const a=t-2.13
    moon.setPose({position:[137*Math.cos(a),55+9*Math.sin(2*t)+38*k,130*Math.sin(a)],yaw:time*28})
    comet.setPose({position:[-120*Math.cos(1.46*t),-54+10*Math.sin(t)-50*k,110*Math.sin(t+.24)]})
    probe.setPose({position:[130*Math.cos(-t+.28),48+12*Math.cos(t)+51*k,124*Math.sin(-t+.28)],
      lean:-24+8*Math.sin(t*3),yaw:time*16})
    return scene.draw(ctx,{target:[0,0,0],yaw,pitch,roll,zoom:zoom/(1+.32*k),distance:720},models,quality)
  }
  return {models,draw}
}
