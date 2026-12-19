// Cloud Post · an original model shared by the browser and the AIUI page.
// Assemble once. Every frame only the propeller, ears and group transforms move.
import { createModel, material, sampleTrack } from '../chuzhao3d.js'

const TAU = 2*Math.PI
function oval(c,x,y,w,h,color) {
  c.beginPath()
  c.ellipse(x,y,w,h,0,0,TAU)
  c.fillStyle = color
  c.fill()
}
const wink = [[0,1],[2.44,1],[2.53,.09],[2.62,1],[4,1]]
export function createFlight(mono = false) {
  const color = (rgb, intensity) => mono ? green(intensity) : rgb
  function green(k) {
    return '#' + [64,255,94].map(n => Math.round(n*k).toString(16).padStart(2,'0')).join('')
  }
  const ramps = {
    '#fff9ed': ['#ffffff','#fff6e2','#d5a98f','#ffeace'],
    '#fff1cb': ['#ffffef','#ffeabc','#ca764a','#ffeead'],
    '#ff5537': ['#ffc47b','#ff5634','#aa222b','#ff6a30'],
    '#ffb421': ['#fff2a2','#ffba21','#dd5410','#ffab26'],
    '#179ab2': ['#87fff2','#20b1c7','#103c62','#5ae2ce']
  }
  function enamel(hex, level, edge, width = 1.3) {
    return material({ color: hex, lineWidth: width, edge: color(edge,Math.min(1,level+.3)),
      shine: color('#fffdf3',1),
      tones: mono ? [green(level+.14),green(level),green(level*.33),green(level*.85)] : ramps[hex] })
  }
  const red = enamel('#ff5537',.56,'#bb3022')
  const cream = enamel('#fff1cb',.82,'#ca9867')
  const white = enamel('#fff9ed',.84,'#cea27e')
  const ink = enamel('#213249',.18,'#172339')
  const teal = enamel('#179ab2',.32,'#125475')
  const amber = enamel('#ffb421',.72,'#bc5d18')
  const pink = enamel('#ff8a7f',.43,'#e36158',.7)
  const dark = color('#151d39',.04), snow = color('#fffbe5',.98)
  const body = createModel(), pilot = createModel(), prop = createModel()
  const gear = createModel(), tail = createModel(), wings = [createModel(),createModel()]
  const models = [body, pilot, prop, gear, tail, ...wings]
  function ball(model, center, radii, mat, opt) {
    return model.ellipsoid({ center, radii, material:mat, ...opt })
  }
  function link(m,from,to,radius,mat,opt) {
    return m.segment({ from, to, radius, material:mat, ...opt })
  }
  function insignia(s) {
    for (const side of [-1,1]) {
      s.decal(90*side,14,c => {
        oval(c,0,0,14,14,snow)
        oval(c,0,0,11,11,color('#174770',.18))
        c.beginPath()
        for (let j=0; j<10; j++) {
          const a = j*TAU/10-TAU/4, r = j%2 ? 3.6 : 8.2
          c.lineTo(r*Math.cos(a),r*Math.sin(a))
        }
        c.closePath(); c.fillStyle = snow; c.fill()
      })
    }
  }

  // Fuselage, cowling and a raised cockpit lip.
  ball(body,[0,1,8],[41,33,91],red,{surface:insignia})
  ball(body,[0,2,-57],[39,34,29],cream)
  ball(body,[0,2,-76],[35,30,22],teal)
  ball(body,[0,3,-89],[28,24,15],amber)
  ball(body,[0,28,4],[32,11,42],ink)
  ball(body,[0,31,4],[30,9,40],amber)
  ball(body,[0,34,5],[26,8,37],ink)

  // A pair of swept wings and a wheel assembly with independent axles.
  for (let i=0; i<2; i++) {
    const side = 2*i-1, wing = wings[i]
    ball(wing,[side*83,-4,-15],[69,8,32],amber,{tilt:-side*4})
    ball(wing,[side*136,.1,-15],[19,7.3,22],cream)
    ball(wing,[side*147,1,-15],[11,6.8,15],red)
    ball(wing,[side*84,4,-12],[13,2.8,13],cream)
    ball(wing,[side*84,5.7,-12],[8.7,2.3,8.7],red)
    link(gear,[side*14,-12,-29],[side*30,-48,-30],4,teal)
    ball(gear,[side*30,-48,-30],[8.2,14,14],ink)
    ball(gear,[side*36,-48,-30],[4.5,8,8],cream)
    ball(gear,[side*39.6,-48,-30],[3.2,5,5],red)
    ball(tail,[side*31,12,90],[37,4.8,20],teal)
    ball(tail,[side*56,13,90],[12,4,13],cream)
  }
  ball(tail,[0,24,94],[7.2,35,21],red,{splay:17, surface:insignia})
  ball(tail,[0,52,100],[7,10,12],cream)
  ball(tail,[0,-20,82],[6,9,9],ink)

  // The two propeller blades rotate about the hub in model space.
  const blades = [-1,1].map(side => ({
    side, blade: link(prop,[0,0,-109],[0,60,-109],8,ink),
    tip: ball(prop,[0,0,-109],[6.9,8,4],amber)
  }))
  ball(prop,[0,3,-112],[12,12,14],red)
  ball(prop,[0,3,-123],[5.3,5.3,6.2],cream)

  // Surface art follows the projected tangent plane and fades at the silhouette.
  let blink = 1
  function face(s) {
    for (const side of [-1,1]) {
      s.decal(side*25,2,c => {
        oval(c,0,0,3.8,5.6*blink,dark)
        if (blink > .55) oval(c,-1.1,-1.8,1.25,1.6,snow)
      })
      s.decal(side*41,-14,c => oval(c,0,0,4.6,2.6,color('#fa9681',.53)))
    }
    s.decal(0,-9,c => {
      oval(c,0,0,2.8,1.9,dark)
      c.strokeStyle = dark; c.lineWidth = 1.4; c.lineCap = 'round'
      c.beginPath()
      c.moveTo(-5,3); c.quadraticCurveTo(-2,6,0,1)
      c.quadraticCurveTo(2,6,5,3); c.stroke()
    })
  }
  ball(pilot,[0,45,0],[20,20,17],teal)
  ball(pilot,[0,48,-2],[25,8.5,22.5],red)
  ball(pilot,[0,69,-3],[29,26,26],white,{surface:face})
  const ears = []
  for (const side of [-1,1]) {
    ears.push({ side,
      outer: ball(pilot,[side*14,99,2],[9,25,8],white),
      inner: ball(pilot,[side*14,100,-5],[5,19,3.5],pink) })
    ball(pilot,[side*28,67,1],[6,12,11],teal)
    ball(pilot,[side*30,67,1],[6,8,8],amber)
    ball(pilot,[side*12,86,-20.5],[12.9,10.2,8.2],ink)
    ball(pilot,[side*12,86.5,-24.5],[10.5,8.2,6.6],teal)
    link(pilot,[side*15,46,-2],[side*23,40,-19],5.6,teal)
    ball(pilot,[side*23,40,-18],[8,7,10],white)
  }

  function draw(ctx,scene,{ time = 0, yaw = -48, pitch = 14, roll = 0, zoom = 1,
    spread = 0, quality = 'gloss' } = {}) {
    const phase = time*TAU/4
    const lift = 4*Math.sin(phase)
    const x = spread, a = time*TAU*.75+.46
    blink = sampleTrack(wink,time,true)
    for (const { side, blade, tip } of blades) {
      const dx = side*Math.cos(a), dy = side*Math.sin(a)
      blade.endpoints([0,3,-109],[dx*61,3+dy*61,-109],8)
      tip.move([dx*57,3+dy*57,-109]).shape([7,5.4,5.6],-a*360/TAU)
    }
    for (const { side, outer, inner } of ears) {
      const tilt = side*(16+5*Math.sin(phase*2+side))
      outer.shape([9,25,8],tilt,18)
      inner.shape([5,19,3.5],tilt,18)
    }
    body.setPose({position:[0,lift,0]})
    pilot.setPose({position:[0,lift+49*x,0],lean:3*Math.sin(phase)})
    gear.setPose({position:[0,lift-40*x,0]})
    prop.setPose({position:[0,lift,-60*x]})
    tail.setPose({position:[0,lift,56*x]})
    for (let i=0; i<2; i++) wings[i].setPose({position:[(2*i-1)*66*x,lift,0]})
    const camera = {target:[0,26,0],distance:630,yaw,pitch,roll,zoom:zoom/(1+.43*x)}
    return scene.draw(ctx,camera,models,quality)
  }
  return {draw,models}
}
