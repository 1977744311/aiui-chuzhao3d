import { createModel, material } from '../aiui/chuzhao3d.js'

// Shared modelling helpers. All palette entries use the same four-stop enamel
// and can be remapped to a single green channel without changing geometry.
export function studio(mono) {
  const models = []
  const group = () => { const m = createModel(); models.push(m); return m }
  const green = value => '#' + [64,255,94].map(c => Math.round(c*Math.min(1,value)).toString(16).padStart(2,'0')).join('')
  const color = (hex, value) => mono ? green(value) : hex
  function enamel(light,base,dark,rim,k,edge = dark,weight = 1.15) {
    return material({ tones: mono ? [green(k+.17),green(k),green(.38*k),green(.81*k)] : [light,base,dark,rim],
      edge: color(edge,k+.22), lineWidth:weight, shine:color('#fffbed',.98) })
  }
  const ice = enamel('#ffffff','#ebf4f6','#829bbf','#c3eeff',.75,'#6c88ae')
  const cream = enamel('#ffffff','#fff0cf','#db9961','#ffe9bc',.8,'#d28050')
  const gold = enamel('#fff6a9','#ffbd31','#ce5122','#ffb543',.65,'#d36623')
  const navy = enamel('#456084','#1b2c4d','#08152b','#67748e',.15,'#102449')
  const blue = enamel('#91fff3','#0db5c5','#125188','#73e5ff',.43,'#1b5c80')
  const ruby = enamel('#ffbc71','#ff5739','#ae172f','#ff9270',.55,'#b33223')
  function ball(m,center,radii,mat,style = {}) {
    return m.ellipsoid({center,radii,material:mat,...style})
  }
  function bar(m,from,to,radius,mat) { return m.segment({from,to,radius,material:mat}) }
  return {models,group,ball,bar,enamel,color,ice,cream,gold,navy,blue,ruby}
}
export const tau = 2*Math.PI
export function dot(c,x,y,rx,ry,fill) {
  c.beginPath()
  c.ellipse(x,y,rx,ry,0,0,tau)
  c.fillStyle = fill
  c.fill()
}
