// Post-process the original one-page frame, using the space reserved for flat
// paint when depth testing is enabled. No pointer or buffer crosses JS per part.
// Seven doubles per conic: PAINT + 144 * 7 = 8128, within the 8192-slot page.
import { COMMANDS, ORDER, PROJECTED, PAINT, CAPACITY } from './surface'

@inline function rd(i:i32):f64 { return load<f64>(i<<3) }
@inline function wr(i:i32,x:f64):void { store<f64>(i<<3,x) }

// Same arithmetic as footprint() in src/depth.js. Use the inverse rows of
// the transformed axes even with anisotropic group stretch.
export function conic(i:i32,o:i32,width:f64,height:f64):bool {
  const p=COMMANDS+16*i
  const fx=rd(p+3), fy=rd(p+4), fz=rd(p+5)
  const ux=rd(p+6), uy=rd(p+7), uz=rd(p+8)
  const sx=rd(p+9), sy=rd(p+10), sz=rd(p+11)
  const a=uy*sz-uz*sy, b=uz*sx-ux*sz, c=ux*sy-uy*sx
  const d=sy*fz-sz*fy, e=sz*fx-sx*fz, f=sx*fy-sy*fx
  const g=fy*uz-fz*uy, h=fz*ux-fx*uz, l=fx*uy-fy*ux
  const det=a*fx+b*fy+c*fz
  if (!isFinite(det) || det==0) return false
  const tx=rd(p)-rd(0), ty=rd(p+1)-rd(1), tz=rd(p+2)-rd(2)
  const iw=1.0/det, ir=1.0/(det*rd(12)), iv=-ir
  const x=(a*tx+b*ty+c*tz)*iw, y=(d*tx+e*ty+f*tz)*iw, v=(g*tx+h*ty+l*tz)*iw
  const X=(a*rd(6)+b*rd(7)+c*rd(8))*ir, Y=(d*rd(6)+e*rd(7)+f*rd(8))*ir, V=(g*rd(6)+h*rd(7)+l*rd(8))*ir
  const J=(a*rd(9)+b*rd(10)+c*rd(11))*iv, K=(d*rd(9)+e*rd(10)+f*rd(11))*iv, L=(g*rd(9)+h*rd(10)+l*rd(11))*iv
  const z=rd(o+3), ww=x*x+y*y+v*v, k=ww-1
  const zf=rd(3)*fx+rd(4)*fy+rd(5)*fz, zu=rd(3)*ux+rd(4)*uy+rd(5)*uz, zs=rd(3)*sx+rd(4)*sy+rd(5)*sz
  if (k<=0 || z<=Math.sqrt(zf*zf+zu*zu+zs*zs)) return false
  const wu=x*X+y*Y+v*V, wh=x*J+y*K+v*L
  const A=k*(X*X+Y*Y+V*V)-wu*wu, B=k*(X*J+Y*K+V*L)-wu*wh, D=k*(J*J+K*K+L*L)-wh*wh
  const den=A*D-B*B
  if (!(den>0 && A>0 && D>0)) return false
  const dx=(D*wu-B*wh)/(den*z), dy=(A*wh-B*wu)/(den*z)
  const peak=ww/(z*z)+(dx*wu+dy*wh)/z
  const cx=rd(o)+dx, cy=rd(o+1)+dy
  const xx=peak*D/den, xy=-peak*B/den, yy=peak*A/den
  if (!(xx>0 && yy>0) || !isFinite(xx+yy+cx+cy)) return false
  const rx=Math.sqrt(xx), ry=Math.sqrt(yy)
  if (cx+rx<0 || cx-rx>width || cy+ry<0 || cy-ry>height) return false
  wr(o,cx); wr(o+1,cy); wr(o+4,rx); wr(o+5,xy/rx); wr(o+6,Math.sqrt(peak/D))
  const q=PAINT+7*i
  wr(q,Math.sqrt(peak/A));wr(q+1,ry);wr(q+2,-B/A);wr(q+3,(ww/z+dx*wu+dy*wh)/k)
  wr(q+4,wu/k);wr(q+5,wh/k);wr(q+6,Math.sqrt(peak)/k)
  return true
}

export function prepare(n:i32,depth:i32,gloss:i32,width:f64,height:f64):void {
  if (n>CAPACITY) return
  for (let j=0;j<n;j++) {
    const i=<i32>rd(ORDER+j)
    if (i<0 || i>=CAPACITY) continue
    const o=PROJECTED+16*i
    if (depth!=0 && !conic(i,o,width,height)) {
      wr(ORDER+j,-1)
      continue
    }
    const a=rd(o+4), h=rd(o+5), d=rd(o+6)
    const xx=a*a, yy=h*h+d*d, xy=2*a*h
    const major=Math.sqrt((xx+yy+Math.sqrt((xx-yy)*(xx-yy)+xy*xy))/2)
    wr(o+10,major);wr(o+11,a*d/major)
    wr(o+12,Math.atan2(Math.abs(xy)<1e-12*(xx+yy)?0:xy,xx-yy)/2)
    wr(o+15,Math.min(1.6,Math.max(.7,rd(o+2)*.9)))
    if (gloss==0) continue
    const vx=rd(o+7)*1.05-.26,vy=rd(o+8)*1.05-.82
    const l=Math.sqrt(vx*vx+vy*vy), inv=l==0?1:1/l
    const c=(-.6*vx-.8*vy)*inv,s=(.8*vx-.6*vy)*inv
    // Preserve the unrotated disc in 8,13,14 for clipping the decal layer.
    wr(o+8,a);wr(o+13,h);wr(o+14,d)
    wr(o+4,a*c);wr(o+5,h*c+d*s);wr(o+6,-a*s);wr(o+7,d*c-h*s)
  }
}
