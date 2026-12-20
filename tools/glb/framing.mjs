// Rotation-invariant framing for a fitted asset. For p = c + A u, |u|<=1,
// |p|² <= |c|² + 2 |Aᵀc| + max |axis|² for perpendicular half axes.
// Include the perspective silhouette of the bounding sphere. Use the same
// camera for the comparison mesh and its assembly.
export function fitCamera(asset){
  if(asset.format!=='chuzhao3d/toon-1')return 1
  let radius=0
  for(const g of asset.model.groups)for(const p of g.parts){
    const [x,y,z]=p.center
    const extent=p.axes?Math.max(...p.axes.map(v=>Math.hypot(...v))):Math.max(...p.radii)
    const support=p.axes?Math.hypot(...p.axes.map(a=>x*a[0]+y*a[1]+z*a[2])):Math.hypot(x,y,z)*extent
    radius=Math.max(radius,Math.sqrt(x*x+y*y+z*z+2*support+extent*extent))
  }
  return Math.min(1,112/(radius||112))
}
