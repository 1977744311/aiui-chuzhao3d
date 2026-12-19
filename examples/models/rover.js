import { studio, tau, dot } from './kit.js'

export function createRover(mono=false) {
  const {models,group,ball,bar,enamel,color,ice,gold,navy,ruby,blue} = studio(mono)
  const visor = enamel('#3f7395','#102947','#060f25','#306680',.11,'#182c58')
  const rubber = enamel('#7a8098','#303a56','#0d1432','#576785',.2,'#1f2841')
  const lens = enamel('#b7fffd','#47f0e6','#1f94ba','#6bffff',.78,'#99ffff')
  const bright = color('#a1ffff',1), dark = color('#0c2038',.08)
  const chassis=group(), neck=group(), scanner=group(), mast=group(), arms=group()
  const bogies=[group(),group()]
  const wheels=[]
  ball(chassis,[0,-19,0],[67,25,70],navy)
  ball(chassis,[0,-8,0],[70,22,71],ice)
  ball(chassis,[0,-2,-3],[60,17,64],gold)
  ball(chassis,[0,-19,-60],[45,13,16],navy)
  for(const d of [-1,1]) {
    ball(chassis,[d*28,-17,-70],[8,7,8],lens)
    ball(chassis,[d*27,-17,67],[8,6,7],ruby)
    bar(chassis,[d*42,-22,-36],[d*42,-22,36],9,blue)
  }
  // The stalk and the stereo sensor pan independently of the wheelbase.
  ball(neck,[0,7,0],[33,10,34],blue)
  ball(neck,[0,14,0],[26,11,27],navy)
  bar(neck,[0,8,0],[0,59,0],20,ice)
  ball(neck,[0,37,0],[25,10,26],gold)
  ball(scanner,[0,0,0],[56,35,33],ice)
  ball(scanner,[0,0,-15],[50,29,27],navy)
  ball(scanner,[0,0,-21],[47,26,24],visor,{
    surface:s=>s.decal(0,-14,c=>{
      c.lineWidth=1.8; c.lineCap='round'; c.strokeStyle=bright
      c.beginPath(); c.moveTo(-5,0); c.quadraticCurveTo(0,3,5,0); c.stroke()
    })
  })
  for(const d of [-1,1]) {
    ball(scanner,[d*20,4,-42],[5.8,10,4],lens)
    ball(scanner,[d*53,0,0],[10,17,17],gold)
    ball(scanner,[d*58,0,0],[7,11,11],blue)
    ball(scanner,[d*59,1,0],[7,5,5],navy)
    // Two grippers, each with its own hinge and opposing fingertips.
    bar(arms,[d*44,-7,-23],[d*78,17,-39],7,navy)
    ball(arms,[d*77,16,-37],[11,11,11],gold)
    bar(arms,[d*77,19,-38],[d*83,6,-70],7,ice)
    ball(arms,[d*82,7,-69],[9,9,9],blue)
    for(const k of [-1,1]) {
      bar(arms,[d*82,7,-69],[d*82,7+k*10,-80],4,navy)
      bar(arms,[d*82,7+k*10,-79],[d*82,7+k*6,-91],3.1,gold)
    }
  }
  bar(mast,[20,0,39],[32,93,47],3.6,navy)
  ball(mast,[32,95,47],[9,9,9],ruby)
  bar(mast,[-22,2,39],[-27,53,56],4,blue)
  ball(mast,[-27,56,56],[16,6,16],ice,{splay:-20})
  ball(mast,[-27,60,52],[6,6,6],gold)
  let spin=0
  for(let i=0;i<2;i++) {
    const d=2*i-1, chassisSide=bogies[i]
    const hub=s=>s.decal(d*90,0,c=>{
      dot(c,0,0,5.6,5.6,dark)
      for (let n=0;n<4;n++) {
        const a=spin*d+n*tau/4
        dot(c,8*Math.cos(a),8*Math.sin(a),1.6,1.6,dark)
      }
    })
    for(let j=-1;j<=1;j++) {
      const z=49*j
      bar(chassisSide,[d*31,-13,z*.66],[d*63,-46,z],6,navy)
      const tire=ball(chassisSide,[d*65,-45,z],[14,23,23],rubber)
      const rim=ball(chassisSide,[d*74,-45,z],[8,17,17],ice)
      const cap=ball(chassisSide,[d*80,-45,z],[5.6,12,12],gold,{surface:hub})
      wheels.push({d,j,z,tire,rim,cap})
    }
  }
  function draw(ctx,scene,{time=0,yaw=-36,pitch=14,roll=0,zoom=1,spread=0,quality='gloss'}={}) {
    const t=time*tau/5, k=spread
    const bob=2*Math.sin(3*t)
    spin=time*2.6
    for(const {d,j,z,tire,rim,cap} of wheels) {
      const y=-45+3*Math.sin(3*t+j*1.6+d*.28)
      tire.move([d*65,y,z]); rim.move([d*74,y,z]); cap.move([d*80,y,z])
    }
    chassis.setPose({position:[0,bob,0],lean:2*Math.sin(t)})
    neck.setPose({position:[0,bob+15*k,0]})
    scanner.setPose({position:[0,63+bob+47*k,-6],yaw:17*Math.sin(t),lean:3*Math.sin(2*t)})
    mast.setPose({position:[0,bob+15*k,62*k]})
    arms.setPose({position:[0,bob+8*k,-56*k],spin:3*Math.sin(2*t)})
    for (let i=0;i<2;i++) bogies[i].setPose({position:[(i*2-1)*36*k,-32*k,0]})
    return scene.draw(ctx,{target:[0,13,0],yaw,pitch,roll,distance:680,zoom:1.16*zoom/(1+.43*k)},models,quality)
  }
  return {models,draw}
}
