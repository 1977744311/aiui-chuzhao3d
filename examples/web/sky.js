// The sky is a 2D backdrop. The aircraft and every visible part are 3D.
export function sky(ctx, w, h, mono = false) {
  ctx.save()
  const g = ctx.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#9fd5f6')
  g.addColorStop(.63,'#d3eff9')
  g.addColorStop(1,'#fff6df')
  ctx.fillStyle = mono ? '#020a04' : g
  ctx.fillRect(0,0,w,h)
  if (!mono) {
    function cloud(x,y,r) {
      ctx.beginPath()
      for (const [dx,dy,rx,ry] of [[-.42,.07,.49,.15],[.39,.1,.6,.12],[-.22,0,.34,.31],[.17,.04,.28,.21]]) {
        ctx.moveTo(x+dx*r+rx*r,y+dy*r)
        ctx.ellipse(x+dx*r,y+dy*r,rx*r,ry*r,0,0,Math.PI*2)
      }
      ctx.fill()
    }
    ctx.fillStyle = '#ffffff'
    ctx.globalAlpha = .48
    for (const [x,y,r] of [[.005,.49,.21],[.16,.68,.064],[.87,.4,.12],[1.03,.76,.23],[.71,.18,.05]]) {
      cloud(x*w,y*h,Math.min(w,h*2.3)*r)
    }
    ctx.globalAlpha = .32
    cloud(.08*w,.85*h,.14*w)
    cloud(.79*w,.8*h,.06*w)
    cloud(.97*w,.25*h,.05*w)
  }
  const d = Math.min(w/560,h/350)
  ctx.translate(w*.5,h*.53)
  ctx.scale(d,d)
  ctx.rotate(-.15)
  ctx.lineWidth = 1.3
  ctx.globalAlpha = mono ? .38 : .78
  ctx.strokeStyle = mono ? '#40ff5e' : '#ffffff'
  ctx.setLineDash([5,6])
  ctx.beginPath()
  ctx.ellipse(0,0,226,109,0,0,Math.PI*2)
  ctx.stroke()
  ctx.setLineDash([])
  for (const a of [-2.8,-1.05,.22,2.24]) {
    ctx.beginPath()
    ctx.arc(226*Math.cos(a),109*Math.sin(a),3,0,Math.PI*2)
    ctx.fillStyle = ctx.strokeStyle
    ctx.fill()
  }
  ctx.restore()
}
