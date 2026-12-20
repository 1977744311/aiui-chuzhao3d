// An original skinned reef fish. Regenerate with node tools/glb/samples/reef.mjs.
import {Document,NodeIO} from '@gltf-transform/core'
import {createCanvas} from '@napi-rs/canvas'
import {fileURLToPath} from 'node:url'
import {writeFile} from 'node:fs/promises'

const doc=new Document(),buf=doc.createBuffer(),scene=doc.createScene('Reef')
doc.getRoot().setDefaultScene(scene)
function data(type,array) {
  return doc.createAccessor().setType(type).setArray(array).setBuffer(buf)
}
const f=(type,values)=>data(type,new Float32Array(values))
const w=512,h=256,c=createCanvas(w,h),pen=c.getContext('2d')
const palette=['#122c44','#f7f0d7','#087d86','#f66d2c','#f9b83a','#b53927','#fffef4','#58d8c2']
for(let i=0;i<palette.length;i++){
  pen.fillStyle=palette[i];pen.fillRect(i*w/8,192,w/8,64)
}
const gradient=pen.createLinearGradient(0,0,0,190)
for(const [t,color] of [[0,'#ee5528'],[.26,'#ff8d30'],[.55,'#ff7423'],[.78,'#ffb139'],[1,'#ffe09c']])gradient.addColorStop(t,color)
pen.fillStyle=gradient;pen.fillRect(0,0,w,192)
for(const [mid,span,bow] of [[.285,.089,.058],[.554,.125,-.043],[.84,.075,.025]]){
  for(const [pad,paint] of [[.023,'#233245'],[0,'#fff4d4']]){
    pen.fillStyle=paint
    for(let i=0;i<192;i++){
      const y=2*i/192-1,x=mid+bow*(2*y*y-1)
      pen.fillRect((x-span*.5-pad)*w,i,(span+2*pad)*w,1)
    }
  }
}
for(const [x,y,r] of [[197,103,5],[208,118,3],[186,118,3],[350,127,6],[363,115,4],[369,135,3]]){
  pen.fillStyle='#ffce68';pen.beginPath();pen.arc(x,y,r,0,Math.PI*2);pen.fill()
}
const tex=doc.createTexture('Reef stripes').setImage(new Uint8Array(c.toBuffer('image/png'))).setMimeType('image/png')
const mat=doc.createMaterial('Ink and apricot').setMetallicFactor(0).setRoughnessFactor(.66).setBaseColorTexture(tex)
const points=[],normal=[],uv=[],joints=[],weights=[],ix=[]
const P=Math.PI
function mix(x){const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)}
function shell(center,r,color,tilt=0,angle=0,steps=24,rows=14,shape=''){
  const first=points.length/3
  const rot=([x,y,z])=>{
    const a=x*Math.cos(tilt)-y*Math.sin(tilt),b=x*Math.sin(tilt)+y*Math.cos(tilt)
    return [a*Math.cos(angle)-z*Math.sin(angle),b,z*Math.cos(angle)+a*Math.sin(angle)]
  }
  const index=(y,x)=>first+(y===0?0:y===rows?(rows-1)*steps+1:1+(y-1)*steps+(x%steps))
  for(let y=0;y<=rows;y++){
    const t=y*P/rows,s=Math.sin(t)
    for(let x=0;x<(y===0||y===rows?1:steps);x++){
      const a=x*P*2/steps,q=[s*Math.cos(a),Math.cos(t),s*Math.sin(a)]
      const k=shape==='body'?1-.31*q[0]:1
      const v=rot([q[0]*r[0],q[1]*r[1]*k,q[2]*r[2]*k])
      const p=v.map((n,i)=>n+center[i])
      points.push(...p)
      const n=rot(q.map((n,i)=>n/r[i]))
      normal.push(...n.map(t=>t/Math.hypot(...n)))
      if(color===null)uv.push(.005+.99*(q[0]+1)/2,(.025+.7*(1-q[1])*.5))
      else uv.push((color+.5)/8,.875)
      const mid=mix((p[0]+.13)/.98),tip=mix((p[0]-.9)/.58)
      joints.push(0,mid>tip?1:0,tip>0?2:0,0);weights.push(1-mid,mid-tip,tip,0)
    }
  }
  for(let y=0;y<rows;y++)for(let x=0;x<steps;x++){
    const a=index(y,x),b=index(y,x+1),d=index(y+1,x),e=index(y+1,x+1)
    if(y>0)ix.push(a,b,d)
    if(y+1<rows)ix.push(b,e,d)
  }
}
shell([0,0,0],[1.19,.645,.49],null,0,0,64,40,'body')
for(const sign of [-1,1]){
  const eye=[-.78,.137,.392*sign]
  shell(eye,[.191,.195,.071],0,0,.23*sign)
  shell([-.79,.143,.418*sign],[.164,.168,.078],1,0,.23*sign)
  shell([-.831,.155,.457*sign],[.115,.126,.066],0,0,.23*sign)
  shell([-.878,.205,.509*sign],[.041,.041,.024],6,0,.23*sign,16,10)
  shell([-.795,.123,.514*sign],[.018,.019,.014],7,0,0,14,8)
  shell([-.662,-.125,.439*sign],[.082,.037,.025],5,0,0,16,10)
  shell([.099,-.151,sign*.473],[.348,.16,.093],0,-.57,.41*sign)
  shell([.069,-.134,sign*.489],[.302,.128,.102],2,-.57,.41*sign)
  shell([.095,-.123,sign*.550],[.221,.035,.05],7,-.57,.41*sign)
}
shell([-1.152,-.083,0],[.086,.025,.159],5,-.32)
shell([.09,.60,0],[.447,.231,.077],0,-.27)
shell([.054,.58,0],[.396,.214,.081],4,-.27)
shell([.37,-.53,0],[.29,.142,.071],0,-.34)
shell([.34,-.51,0],[.253,.124,.077],3,-.34)
for(const sign of [-1,1]){
  shell([1.35,.167*sign,0],[.399,.172,.084],0,.683*sign)
  shell([1.315,.15*sign,0],[.358,.147,.091],3,.683*sign)
  shell([1.27,.124*sign,0],[.271,.057,.098],4,.683*sign)
}
const prim=doc.createPrimitive().setMaterial(mat)
  .setAttribute('POSITION',f('VEC3',points)).setAttribute('NORMAL',f('VEC3',normal))
  .setAttribute('TEXCOORD_0',f('VEC2',uv)).setAttribute('JOINTS_0',data('VEC4',new Uint8Array(joints)))
  .setAttribute('WEIGHTS_0',f('VEC4',weights)).setIndices(data('SCALAR',new Uint16Array(ix)))
const skin=doc.createSkin('Spine')
const bones=[doc.createNode('Body'),doc.createNode('Tail').setTranslation([.37,0,0]),doc.createNode('Fin').setTranslation([.72,0,0])]
bones[0].addChild(bones[1]);bones[1].addChild(bones[2]);scene.addChild(bones[0])
for(const bone of bones)skin.addJoint(bone)
const inverse=[0,.37,1.09].flatMap(x=>[1,0,0,0,0,1,0,0,0,0,1,0,-x,0,0,1])
skin.setSkeleton(bones[0]).setInverseBindMatrices(f('MAT4',inverse))
scene.addChild(doc.createNode('Reef').setMesh(doc.createMesh('Fish').addPrimitive(prim)).setSkin(skin))
for(const [name,duration,speed,lift] of [['Glide',3,1,.12],['Swim',1.6,2,.06],['Nod',2.4,1,.14]]){
  const clip=doc.createAnimation(name),t=Array.from({length:33},(_,i)=>i/32)
  const input=f('SCALAR',t.map(q=>q*duration))
  function track(id,path,fn){
    const output=f(path==='rotation'?'VEC4':'VEC3',t.flatMap(q=>fn(q*2*P)))
    const sampler=doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR')
    const channel=doc.createAnimationChannel().setSampler(sampler).setTargetNode(bones[id]).setTargetPath(path)
    clip.addSampler(sampler).addChannel(channel)
  }
  track(0,'translation',a=>[0,Math.sin(a)*lift,0])
  track(0,'rotation',a=>{
    const angle=name==='Nod'?.265*(1-Math.cos(2*a)):.08*Math.sin(a)
    return [0,0,Math.sin(angle*.5),Math.cos(angle*.5)]
  })
  for(const i of [1,2])track(i,'rotation',a=>{
    const angle=(i===1?.17:.24)*Math.sin(a*speed-(i-1)*.77)
    return [0,Math.sin(angle),0,Math.cos(angle)]
  })
}
const path=fileURLToPath(new URL('reef.glb',import.meta.url))
const binary=await new NodeIO().writeBinary(doc)
await writeFile(path,binary)
console.log('reef.glb',points.length/3,'vertices',ix.length/3,'triangles',binary.length,'bytes')
