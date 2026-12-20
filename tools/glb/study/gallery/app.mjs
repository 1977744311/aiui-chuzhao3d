import {createToonPlayer} from '../../../../chuzhao3d.js'
import {createMeshPlayer} from '../../../../chuzhao-mesh.js'
const $=id=>document.getElementById(id)
const data=JSON.parse($('manifest').textContent)
const records=data.rows
const num=n=>n.toLocaleString('en-US')
const pct=n=>n==null?'—':(n*100).toFixed(1)+'%'
const pair=[$('mesh'),$('grain')]
const contexts=pair.map(c=>c.getContext('2d'))
let entry,source,adapted,raw,task,resizeToken=0,playing=false,spinning=false,raf=0,last=0,visible=true
let yaw=-30,pitch=8,zoom=1,seconds=0,drag
const prefersStill=matchMedia('(prefers-reduced-motion: reduce)')
const clip=()=>Number($('clip').value||-1)
const duration=()=>adapted?.clips[clip()]?.duration||0
const text=(key,v)=>{$(key).textContent=v}
const size=n=>n<1048576?(n/1024).toFixed(0)+' KiB':(n/1048576).toFixed(2)+' MiB'
const all=records.length
text('total',all)
text('summary',all+' 个公开模型，同一套参数。每个模型最多使用 1,024 个椭球。')
for(const category of new Set(records.map(r=>r.category)))$('filter').add(new Option(category,category))
$('filter').add(new Option('首轮留样','holdout'))
$('filter').add(new Option('新增留样','unseen'))
if(data.offline){
  for(const a of document.querySelectorAll('a[href^="./"]')){
    if(a.getAttribute('href')==='./convert.html')continue
    a.href='https://1977744311.github.io/aiui-chuzhao3d/'
  }
}
function navigate(r){
  if(entry===r&&adapted){reset();return}
  if(location.hash==='#'+r.id)open(r)
  else location.hash=r.id
}
for(const r of records){
  const button=document.createElement('button')
  button.className='sample'
  button.dataset.id=r.id
  button.setAttribute('aria-label',r.title+' · '+r.id)
  const thumb=new Image()
  thumb.alt='';thumb.src=r.preview
  const name=document.createElement('b'),span=document.createElement('span'),status=document.createElement('small')
  name.textContent=r.title
  status.textContent=num(r.parts)+' 件 · '+(r.clips?r.clips+' 个动作':'静态')
  span.append(name,status)
  button.append(thumb,span)
  button.onclick=()=>navigate(r)
  $('catalog').append(button)
  r.button=button
  const row=$('rows').insertRow()
  const link=document.createElement('button')
  link.textContent=r.title+' · '+r.id
  link.onclick=()=>{
    $('filter').value='';filter(false);navigate(r)
    document.querySelector('.workspace').scrollIntoView({block:'start'})
  }
  row.insertCell().append(link)
  for(const x of [num(r.triangles),num(r.parts),pct(r.iou),pct(r.motion),r.same+'/'+r.frames,size(r.bytes)])row.insertCell().textContent=x
}
function filter(change=true){
  const key=$('filter').value
  const list=records.filter(r=>{
    const show=!key||key===r.category||key===r.phase
    r.button.hidden=!show
    return show
  })
  text('total',list.length)
  if(change&&list.length&&!list.includes(entry))navigate(list[0])
}
$('filter').onchange=()=>filter()
const request=()=>{
  if(!raf&&visible&&!document.hidden&&adapted)raf=requestAnimationFrame(draw)
}
function play(flag){
  playing=flag&&duration()>0
  text('play',playing?'暂停':'播放')
  $('play').setAttribute('aria-pressed',String(playing))
  last=0;request()
}
function spin(flag){
  spinning=flag
  $('orbit').setAttribute('aria-pressed',String(spinning))
  last=0;request()
}
function reset(){yaw=-30;pitch=8;zoom=1;spin(false);request()}
function rotate(dx,dy){
  spin(false);yaw=((yaw+dx)%360+540)%360-180
  pitch=Math.max(-89,Math.min(89,pitch+dy))
  request()
}
function magnify(factor){zoom=Math.max(.42,Math.min(3,zoom*factor));request()}
function draw(now){
  raf=0
  if(!adapted||!visible||document.hidden)return
  const dt=last?Math.min(.12,(now-last)/1000):0
  last=now
  const id=clip(),track=raw.toon.clips[id],d=duration()
  if(spinning)yaw=(yaw+dt*24+180)%360-180
  if(playing&&d)seconds=(seconds+dt)%d
  const w=pair[0].width,h=pair[0].height
  const scale=Math.min(entry.framing??1,entry.scales?.[id]||1)
  const camera={yaw,pitch,distance:840/scale,zoom:zoom*scale*Math.min(w*.87,h*.79)/210}
  source.draw(contexts[0],{camera,clip:track?.sourceIndex??-1,time:seconds,loop:false,lighting:.43})
  adapted.draw(contexts[1],{camera,clip:id,time:seconds,loop:false,detail:$('surface').checked,clear:true})
  $('seek').disabled=!d
  $('seek').value=d?seconds/d:0
  text('clock',seconds.toFixed(2)+' / '+d.toFixed(2)+' s')
  text('angle',Math.round(yaw)+'° / '+Math.round(pitch)+'°')
  if(playing||spinning)request()
}
function free(){
  cancelAnimationFrame(raf);raf=last=0
  source?.dispose();adapted?.dispose()
  source=adapted=null
}
function resize(){
  resizeToken=0
  if(!raw)return
  const el=pair[0]
  const k=Math.min(devicePixelRatio||1,1.6,750/Math.max(el.clientWidth,el.clientHeight))
  const width=Math.max(1,Math.round(el.clientWidth*k)),height=Math.max(1,Math.round(el.clientHeight*k))
  if(source&&el.width===width&&el.height===height)return
  free()
  for(const c of pair){c.width=width;c.height=height}
  const opt={width,height,cy:height*.536}
  source=createMeshPlayer(raw.mesh,opt)
  adapted=createToonPlayer(raw.toon,opt)
  // A backing-store resize clears the canvases. Repaint in this frame.
  draw(performance.now())
}
function updateInfo(r){
  text('triangles',num(r.triangles)+' 面'+(r.repaired?' · 已修复':''))
  text('parts',num(r.parts)+' 件')
  text('iou',pct(r.iou));text('same',r.same+' / '+r.frames)
  text('motion',pct(r.motion));text('clips',r.clips+' / '+r.input)
  text('title',r.title+' · '+r.id)
  text('phase',(r.phase==='unseen'?'新增留样':r.phase==='holdout'?'首轮留样':'开发样本')+'　/　'+size(r.bytes)+' 模型 JS')
  $('source').href=r.source
  text('credit',r.author+' · 转换为椭球并生成对照图')
  $('cc0').hidden=!r.license.includes('CC0')
  $('by').hidden=!r.license.includes('CC BY')
  const notes=[]
  if(r.repaired)notes.push('权重已估算。源文件有 '+r.repaired+' 个顶点缺失有效骨骼权重。两侧都从相邻三角形推算，分数不代表原始骨骼的准确度。')
  if(r.input>r.clips)notes.push('输入有 '+(r.input-r.clips)+' 段动作没有可播放的椭球轨道。')
  if(r.flags.includes('MORPH_BASE_MESH_ONLY'))notes.push('两侧都不播放形变目标，表情或局部变形会缺失。')
  if(r.flags.includes('SCALE_FROZEN'))notes.push('部分缩放轨道未导入。')
  if(r.flags.includes('ALPHA_APPROXIMATED'))notes.push('透明材料和裁切只近似保留。')
  if(r.motion!==null){
    notes.push('共对照 '+num(r.poseFrames)+' 帧，最弱一帧的轮廓重合度为 '+pct(r.worstPose)+'。')
    if(r.changes<r.clips)notes.push('其中 '+(r.clips-r.changes)+' 段在所取时刻未观察到画面变化。')
  }
  if(r.holes)notes.push('4 个静态复核角度中有 '+r.holes+' 个角度的可见孔洞数发生变化。')
  if(r.motion!==null&&r.motion<.9)notes.push('弯曲处的误差较明显，一个椭球只跟随一个主要关节。')
  notes.push('4 个复核视角中最低为 '+pct(r.worst)+'。')
  text('limits',notes.join(''))
}
async function payload(r,signal){
  const local=$('pair-'+r.id)
  let blob
  if(local){
    const str=atob(local.textContent)
    const bytes=new Uint8Array(str.length)
    for(let i=0;i<str.length;i++)bytes[i]=str.charCodeAt(i)
    blob=new Blob([bytes])
  }else{
    const res=await fetch(r.path,{signal,credentials:'omit'})
    if(!res.ok)throw new Error('下载失败 '+res.status)
    blob=await res.blob()
  }
  if(blob.size!==r.length)throw new Error('样本大小不符')
  if(!window.DecompressionStream)throw new Error('需要支持 gzip 解压的新版浏览器')
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json()
}
async function open(r){
  task?.abort()
  const job=task=new AbortController()
  free();raw=null;entry=r;seconds=0
  play(false);reset()
  $('clip').replaceChildren()
  if(r.button.hidden){$('filter').value='';filter(false)}
  for(const x of records)x.button.setAttribute('aria-pressed',String(x===r))
  const list=$('catalog'),box=list.getBoundingClientRect(),focus=r.button.getBoundingClientRect()
  if(focus.top<box.top||focus.bottom>box.bottom)list.scrollTop+=focus.top-box.top-8
  if(focus.left<box.left||focus.right>box.right)list.scrollLeft+=focus.left-box.left
  updateInfo(r)
  $('overlay').hidden=false;$('retry').hidden=true
  $('actions').hidden=true;$('static').hidden=false
  $('surface').parentElement.hidden=true
  text('loading','正在读取'+r.title+' · '+size(r.length))
  text('static','正在准备同步对照…')
  try{
    const loaded=await payload(r,job.signal)
    if(job!==task||job.signal.aborted)return
    raw=loaded
    resize()
    const clips=adapted.clips
    for(const [id,c] of clips.entries())$('clip').add(new Option(c.name,id))
    $('clip').add(new Option('初始姿态',-1))
    $('clip').value=clips.length?'0':'-1'
    $('surface').checked=true
    $('surface').parentElement.hidden=!raw.toon.maps.length
    $('actions').hidden=!clips.length;$('static').hidden=!!clips.length
    text('static',r.input?'仅展示初始姿态 · 未导入形变动作':'静态模型 · 拖动任一侧同步旋转')
    $('overlay').hidden=true
    play(!prefersStill.matches&&!!clips.length)
  }catch(error){
    if(job!==task||job.signal.aborted)return
    free();raw=null
    text('static','可切换其他样本')
    text('loading',r.title+' 载入失败。'+error.message)
    $('retry').hidden=false
  }
}
$('retry').onclick=()=>open(entry)
$('orbit').onclick=()=>spin(!spinning)
$('reset').onclick=reset
$('plus').onclick=()=>magnify(1.2)
$('minus').onclick=()=>magnify(1/1.2)
$('surface').onchange=request
$('clip').onchange=()=>{seconds=0;play(clip()>=0&&!prefersStill.matches)}
$('play').onclick=()=>{
  if(clip()<0)$('clip').value='0'
  play(!playing)
}
$('seek').oninput=()=>{seconds=Number($('seek').value)*duration();play(false)}
for(const canvas of pair){
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return
    spin(false);drag=[e.clientX,e.clientY,e.pointerId];canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(!drag||drag[2]!==e.pointerId)return
    rotate((e.clientX-drag[0])*.55,(e.clientY-drag[1])*.46)
    drag[0]=e.clientX;drag[1]=e.clientY
  }
  canvas.onlostpointercapture=()=>{drag=null}
  canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001))},{passive:false})
  canvas.onkeydown=e=>{
    const step={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,10],ArrowDown:[0,-10]}[e.code]
    if(step){e.preventDefault();rotate(...step)}
    if(e.code==='Space'){e.preventDefault();if(entry.clips)$('play').click();else spin(!spinning)}
  }
}
new ResizeObserver(()=>{
  if(resizeToken)cancelAnimationFrame(resizeToken)
  resizeToken=requestAnimationFrame(resize)
}).observe(pair[0])
new IntersectionObserver(([e])=>{visible=e.isIntersecting;last=0;request()}).observe($('stage'))
document.addEventListener('visibilitychange',()=>{last=0;request()})
function route(){
  if(location.hash==='#top'&&entry&&adapted)return
  const r=records.find(x=>x.id===location.hash.slice(1))||records[0]
  if(entry!==r||!adapted)open(r)
}
window.addEventListener('hashchange',route)
window.addEventListener('pagehide',()=>{
  task?.abort();cancelAnimationFrame(resizeToken);free();raw=null
})
window.addEventListener('pageshow',e=>{if(e.persisted)route()})
route()
