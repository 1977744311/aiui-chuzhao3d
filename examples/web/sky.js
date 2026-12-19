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

function ellipse(c,x,y,w,h,tint,rotation=0) {
  c.fillStyle=tint
  c.beginPath()
  c.ellipse(x,y,w,h,rotation,0,Math.PI*2)
  c.fill()
}
function wash(c,w,h,a,b) {
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,a)
  g.addColorStop(1,b)
  c.fillStyle=g
  c.fillRect(0,0,w,h)
}
function stars(c,w,h,count) {
  for (let i=1;i<=count;i++) {
    const x=w*(.5+.496*Math.sin(i*5.61)),y=h*(.5+.49*Math.sin(i*7.379))
    const r=h*(i%9===0?.003:.0017)
    c.globalAlpha=.34+.3*Math.sin(i*3.79)+.25
    ellipse(c,x,y,r,r,'#fffef1')
    if (i%9===0) {
      ellipse(c,x,y,r*.48,r*3.6,'#fffef1')
      ellipse(c,x,y,r*3.6,r*.48,'#fffef1')
    }
  }
  c.globalAlpha=1
}
function hills(c,w,h,y,amplitude,shade,phase) {
  c.beginPath()
  c.moveTo(0,h)
  for(let i=0;i<=64;i++) {
    const t=i/64
    const yy=y+amplitude*(.55*Math.sin(9*t+phase)+.27*Math.sin(22*t+phase)+.11*Math.cos(47*t))
    c.lineTo(w*t,h*yy)
  }
  c.lineTo(w,h)
  c.closePath()
  c.fillStyle=shade
  c.fill()
}
function pine(c,x,y,h,color) {
  c.fillStyle=color
  c.beginPath()
  for (let i=0;i<3;i++) {
    const b=y-(2-i)*h*.25,r=h*(.13+.05*i)
    c.moveTo(x-r,b)
    c.lineTo(x,b-h*.52)
    c.lineTo(x+r,b)
    c.closePath()
  }
  c.fill()
}
function forest(c,w,h) {
  wash(c,w,h,'#ffcf91','#fff5d7')
  const radius=Math.min(w,h)*.136
  ellipse(c,.79*w,.33*h,radius,radius,'#ffedbf')
  hills(c,w,h,.67,.13,'#ffd195',.78)
  for (let i=0;i<27;i++) {
    const x=i*w/26
    const k=.1+.09*Math.sin(i*23.2)
    pine(c,x,.8*h,h*(.18+k),'#f7bc7e')
  }
  hills(c,w,h,.745,.08,'#f7bc7e',-1.3)
  hills(c,w,h,.84,.07,'#ffe4b4',-.5)
  for (const [x,y,size] of [[.08,.88,.27],[.17,.81,.14],[.945,.86,.32],[.895,.855,.22]]) {
    pine(c,w*x,h*y,h*size,'#cf8c5a')
  }
  hills(c,w,h,.86,.055,'#ffe7bd',.8)
}
function lunar(c,w,h) {
  wash(c,w,h,'#8dbcea','#ecdcf5')
  stars(c,w,h,75)
  const x=.802*w,y=.302*h,r=Math.min(w,h)*.115
  ellipse(c,x,y,r,r,'#e8e8ff')
  ellipse(c,x+.18*r,y+.19*r,r*.8,r*.8,'#ccd3f6')
  ellipse(c,x-.43*r,y-.28*r,r*.18,r*.14,'#ced1ef')
  hills(c,w,h,.69,.16,'#adbfe4',-.82)
  hills(c,w,h,.78,.125,'#859ac8',2.65)
  hills(c,w,h,.795,.045,'#d6e0f7',-1)
  for (const [px,py,k] of [[.78,.86,.044],[.125,.835,.077],[.89,.79,.031],[.065,.79,.025]]) {
    ellipse(c,w*px,h*py,w*k,h*k*.39,'#b1c2e5')
    ellipse(c,w*px,h*(py+.012),w*k*.86,h*k*.26,'#c5d2ed')
  }
}
function space(c,w,h) {
  const g=c.createRadialGradient(w*.49,h*.48,0,w*.5,h*.5,Math.max(w,h)*.58)
  g.addColorStop(0,'#334685');g.addColorStop(.62,'#182957');g.addColorStop(1,'#0c1733')
  c.fillStyle=g
  c.fillRect(0,0,w,h)
  stars(c,w,h,160)
  c.strokeStyle='rgba(171,206,255,.25)'
  c.lineWidth=Math.max(.7,h*.0018)
  c.beginPath()
  c.ellipse(w*.5,h*.55,w*.48,h*.29,-.18,0,2*Math.PI)
  c.stroke()
}
export function backdrop(w,h,id,mono) {
  const canvas=document.createElement('canvas')
  canvas.width=w; canvas.height=h
  const c=canvas.getContext('2d')
  if (mono || id==='plane') sky(c,w,h,mono)
  else if (id==='fox') forest(c,w,h)
  else if (id==='rover') lunar(c,w,h)
  else space(c,w,h)
  return canvas
}
