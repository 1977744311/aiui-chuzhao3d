import {createToonPlayer} from '../../../../chuzhao3d.js'
import {createMeshPlayer} from '../../../../chuzhao-mesh.js'
import {initLanguage,t} from '../../../../examples/web/language.js'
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
const tPlural=(n,one,many)=>n===1?one:many
const all=records.length
text('total',all)
const categories={'动物':'Animals','角色':'Characters','物件':'Objects','机械':'Machines','基础测试':'Test cases','自然':'Nature','建筑':'Buildings'}
const phase=key=>key==='unseen'?t('新增留样','New holdout'):key==='holdout'?t('首轮留样','First holdout'):t('开发样本','Development')
const modelTitle=r=>t(r.title+' · '+r.id,r.id)
const playLabel=()=>text('play',playing?t('暂停','Pause'):t('播放','Play'))
let failure
function loadingLabel(r){
  if(failure){
    text('static',t('可切换其他样本','Try another model.'))
    text('loading',t(r.title+' 载入失败。','Could not load '+r.id+'. ')+failure())
  }else if(!raw){
    text('loading',t('正在读取'+r.title,'Loading '+r.id)+' · '+size(r.length))
    text('static',t('正在准备同步对照…','Preparing comparison…'))
  }else{
    text('static',r.input?t('仅展示初始姿态 · 未导入形变动作','Rest pose only · Morph animation omitted'):t('静态模型 · 拖动任一侧同步旋转','Static model · Drag either view to orbit'))
  }
}
function localize(){
  text('summary',all+t(' 个公开模型，同一套参数。每个模型最多使用 1,024 个椭球。',' public models, one preset and up to 1,024 ellipsoids each.'))
  for(const option of $('filter').options){
    const key=option.value
    if(key)option.text=categories[key]?t(key,categories[key]):phase(key)
  }
  for(const r of records){
    r.button.setAttribute('aria-label',modelTitle(r))
    r.button.querySelector('b').textContent=t(r.title,r.id.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' '))
    r.button.querySelector('small').textContent=num(r.parts)+t(' 件 · ',' parts · ')+
      (r.clips?r.clips+t(' 个动作',tPlural(r.clips,' clip',' clips')):t('静态','Static'))
    r.link.textContent=modelTitle(r)
  }
  if(entry){
    playLabel()
    updateInfo(entry)
    loadingLabel(entry)
    const pose=$('clip').querySelector('[value="-1"]')
    if(pose)pose.text=t('初始姿态','Rest pose')
  }
}
for(const category of new Set(records.map(r=>r.category)))$('filter').add(new Option(category,category))
$('filter').add(new Option('首轮留样','holdout'))
$('filter').add(new Option('新增留样','unseen'))
function navigate(r){
  if(entry===r&&adapted){reset();return}
  if(location.hash==='#'+r.id)open(r)
  else location.hash=r.id
}
for(const r of records){
  const button=document.createElement('button')
  button.className='sample'
  button.dataset.id=r.id
  const thumb=new Image()
  thumb.alt='';thumb.src=r.preview
  const name=document.createElement('b'),span=document.createElement('span'),status=document.createElement('small')
  span.append(name,status)
  button.append(thumb,span)
  button.onclick=()=>navigate(r)
  $('catalog').append(button)
  r.button=button
  const row=$('rows').insertRow()
  const link=document.createElement('button')
  r.link=link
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
  playLabel()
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
  text('triangles',num(r.triangles)+t(' 面',' tris')+(r.repaired?t(' · 已修复',' · Repaired'):''))
  text('parts',num(r.parts)+t(' 件',' parts'))
  text('iou',pct(r.iou));text('same',r.same+' / '+r.frames)
  text('motion',pct(r.motion));text('clips',r.clips+' / '+r.input)
  text('title',modelTitle(r))
  text('phase',phase(r.phase)+' / '+size(r.bytes)+t(' 模型 JS',' model JS'))
  $('source').href=r.source
  text('credit',r.author+t(' · 转换为椭球并生成对照图',' · Adapted to ellipsoids and comparison previews'))
  $('cc0').hidden=!r.license.includes('CC0')
  $('by').hidden=!r.license.includes('CC BY')
  const notes=[]
  if(r.repaired)notes.push(t('权重已估算。源文件有 '+r.repaired+' 个顶点缺失有效骨骼权重。两侧都从相邻三角形推算，分数不代表原始骨骼的准确度。',
    'Missing skin weights on '+r.repaired+' vertices were inferred from adjacent triangles in both views. Scores cannot establish the accuracy of the original rig.'))
  if(r.input>r.clips)notes.push(t('输入有 '+(r.input-r.clips)+' 段动作没有可播放的椭球轨道。',
    (r.input-r.clips)+tPlural(r.input-r.clips,' clip has',' clips have')+' no playable ellipsoid tracks.'))
  if(r.flags.includes('MORPH_BASE_MESH_ONLY'))notes.push(t('两侧都不播放形变目标，表情或局部变形会缺失。',
    'Both views omit morph targets, so expressions or local deformations may be missing.'))
  if(r.flags.includes('SCALE_FROZEN'))notes.push(t('部分缩放轨道未导入。',
    'Some scale tracks were omitted.'))
  if(r.flags.includes('ALPHA_APPROXIMATED'))notes.push(t('透明材料和裁切只近似保留。',
    'Transparency and cutouts are approximate.'))
  if(r.motion!==null){
    notes.push(t('共对照 '+num(r.poseFrames)+' 帧，最弱一帧的轮廓重合度为 '+pct(r.worstPose)+'。',
    num(r.poseFrames)+' frames compared. Lowest motion IoU '+pct(r.worstPose)+'.'))
    if(r.changes<r.clips)notes.push(t('其中 '+(r.clips-r.changes)+' 段在所取时刻未观察到画面变化。',
    'No visible change at the sampled times in '+(r.clips-r.changes)+tPlural(r.clips-r.changes,' clip.',' clips.')))
  }
  if(r.holes)notes.push(t('4 个静态复核角度中有 '+r.holes+' 个角度的可见孔洞数发生变化。',
    'The hole count changed in '+r.holes+' of four validation views.'))
  if(r.motion!==null&&r.motion<.9)notes.push(t('弯曲处的误差较明显，一个椭球只跟随一个主要关节。',
    'Bends are less accurate because each ellipsoid follows one dominant joint.'))
  notes.push(t('4 个复核视角中最低为 '+pct(r.worst)+'。',
    'Lowest IoU across the four validation views '+pct(r.worst)+'.'))
  text('limits',notes.join(t('',' ')))
}
function loadError(zh,en){
  return Object.assign(new Error(t(zh,en)),{localized:()=>t(zh,en)})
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
    if(!res.ok)throw loadError('下载失败 '+res.status,'Download failed · HTTP '+res.status)
    blob=await res.blob()
  }
  if(blob.size!==r.length)throw loadError('样本大小不符','Unexpected sample size')
  if(!window.DecompressionStream)throw loadError('需要支持 gzip 解压的新版浏览器','Use a browser that supports gzip decompression.')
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
  failure=null
  loadingLabel(r)
  try{
    const loaded=await payload(r,job.signal)
    if(job!==task||job.signal.aborted)return
    raw=loaded
    resize()
    const clips=adapted.clips
    for(const [id,c] of clips.entries())$('clip').add(new Option(c.name,id))
    $('clip').add(new Option(t('初始姿态','Rest pose'),-1))
    $('clip').value=clips.length?'0':'-1'
    $('surface').checked=true
    $('surface').parentElement.hidden=!raw.toon.maps.length
    $('actions').hidden=!clips.length;$('static').hidden=!!clips.length
    loadingLabel(r)
    $('overlay').hidden=true
    play(!prefersStill.matches&&!!clips.length)
  }catch(error){
    if(job!==task||job.signal.aborted)return
    free();raw=null
    failure=error.localized||(()=>error.message)
    loadingLabel(r)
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
initLanguage(localize)
localize()
window.addEventListener('hashchange',route)
window.addEventListener('pagehide',()=>{
  task?.abort();cancelAnimationFrame(resizeToken);free();raw=null
})
window.addEventListener('pageshow',e=>{if(e.persisted)route()})
route()
