import {initLanguage,t} from '../../../examples/web/language.js'
import {steps,names,notes} from './messages.mjs'
import {fitCamera} from '../framing.mjs'
import {createAssembly,createScene,createToonPlayer} from '../../../chuzhao3d.js'
import {createMeshPlayer} from '../mesh/player.mjs'
import {viewerHTML} from '../mesh/standalone.mjs'
import {moduleSource} from '../mesh/module.mjs'
const el=id=>document.getElementById(id)
const canvas=el('view'),ctx=canvas.getContext('2d',{willReadFrequently:true})
const workerText=el('worker-source').textContent
const sample=(fish=false)=>new File([Uint8Array.from(atob(el(fish?'fish-data':'sample-data').textContent),c=>c.charCodeAt(0))],fish?'reef.glb':'dive.glb',{type:'model/gltf-binary'})
const human=n=>n>=1048576?(n/1048576).toFixed(2)+' MiB':(n/1024).toFixed(1)+' KiB'
const pct=x=>(x*100).toFixed(1)+'%'
// Keep the live UI separate from the model. Switching languages must not
// restart a worker, seek the clip, or discard a local file or export.
const messages=new WeakMap()
function label(target,zh,en=zh){
  const node=typeof target==='string'?el(target):target
  messages.set(node,[zh,en])
  node.dataset.live=''
  node.textContent=t(zh,en)
}
function relabel(){
  for(const node of document.querySelectorAll('[data-live]'))node.textContent=t(...messages.get(node))
}
function option(key,zh,en){
  const node=new Option('',key)
  label(node,zh,en)
  return node
}
initLanguage(relabel)
let scene,rig,current,photo,file,worker,workerURL,token=0,example=true
let yaw=-21,pitch=12,zoom=1,rotate=false,last=0,raf=0,drag,visible=true
let play=false,seconds=0,lastFrame=0,look='grain',customBudget=false
const defaults=Object.fromEntries(['scope','shade','help','limits','unit','size-title','format','score-label'].map(k=>[k,Array.from(el(k).childNodes)]))
function route(mesh,toon=false){
  el('static-controls').hidden=toon
  el('part-options').hidden=mesh
  el('mesh-options').hidden=!mesh
  if(mesh)label('route-tip','独立三角网格播放器，用于对照原有贴图和蒙皮。',
    'Use the separate mesh player to compare textures and skinning.')
  else if(toon)label('route-tip','原版颗粒保留曲面颜色和关节动作。默认上限 1,024 件，可手动调低。',
    'Grains preserve surface colors and joint motion. Reduce the default limit of 1,024 parts if needed.')
  else label('route-tip','静态部件使用单色底色。选择「原版颗粒」可启用曲面颜色和关节动作。',
    'Static parts use solid colors. Choose Grains for surface colors and joint motion.')
}
function playing(value){
  play=!!value
  lastFrame=0
  label('play',play?'暂停':'播放',play?'Pause':'Play')
  el('play').setAttribute('aria-pressed',String(play))
  request()
}
function changeClip(){
  seconds=0
  playing(Number(el('clip').value)!==-1)
}
el('play').onclick=()=>{if(el('clip').value==='-1')el('clip').value='0';playing(!play)}
el('clip').onchange=changeClip
el('seek').oninput=()=>{
  if(!current?.mesh&&!current?.toon)return
  const index=+el('clip').value
  seconds=Number(el('seek').value)*(current.asset.clips[index]?.duration||0)
  playing(false)
}
el('mono').onchange=()=>{code();request()}
const urls=new Set()
function releaseUrl(url){
  if(url){URL.revokeObjectURL(url);urls.delete(url)}
}
function endJob(){
  worker?.terminate()
  worker=null
  releaseUrl(workerURL)
  workerURL=null
  el('loader').hidden=true
  el('run').disabled=false
  el('budget').disabled=false
  el('mode').disabled=false
  for(const id of ['route','triangles','tex','budget-value'])el(id).disabled=false
}
function cancel(){
  token++
  endJob()
}
function clearScene(){
  scene?.dispose()
  scene=null
}
function discard(){
  clearScene()
  rig=null;current=null
  play=false;seconds=0;lastFrame=0
  el('controls').hidden=true
  el('looks').hidden=true
  el('looks').replaceChildren()
  look='grain'
  el('clip').replaceChildren()
  photo?.close()
  photo=null
  el('review').hidden=true
  el('save').disabled=true
  for(const k of ['size','iou','parts','tris'])label(k,'—')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  for(const c of document.querySelectorAll('#compare canvas'))c.getContext('2d').clearRect(0,0,c.width,c.height)
  label('snippet','// 完成适配后生成接入代码','// Integration code appears after conversion')
}
function status(zh,en,error=false){
  label('state',zh,en)
  el('state').dataset.error=String(error)
}
function stop(){
  rotate=false;last=0
  el('orbit').setAttribute('aria-pressed','false')
  label('orbit','环绕','Orbit')
}
function request(){
  if(!raf&&visible&&!document.hidden&&rig)raf=requestAnimationFrame(draw)
}
function resize(){
  const scale=Math.min(devicePixelRatio||1,1.75,1300/canvas.clientWidth,830/canvas.clientHeight)
  const w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale))
  if(canvas.width!==w||canvas.height!==h){
    canvas.width=w;canvas.height=h
    clearScene()
  }
  request()
}
function draw(now){
  raf=0
  if(!rig||!visible||document.hidden)return
  const w=canvas.width,h=canvas.height
  const visibility=el('mode').value
  if(!current.mesh&&!current.toon&&scene?.visibility!==visibility){
    clearScene()
    scene=createScene({width:w,height:h,visibility,cy:h*.51,capacity:current.report.capacity})
  }
  if(rotate){
    yaw=(yaw+Math.min(50,last?now-last:0)*.026+180)%360-180
    last=now
  }
  ctx.clearRect(0,0,w,h)
  const view={yaw,pitch,distance:840/current.framing,zoom:zoom*current.framing*Math.min(w*.81,h*.85)/210}
  if(current.mesh||current.toon){
    if(!scene)scene=(current.toon?createToonPlayer:createMeshPlayer)(current.asset,{width:w,height:h,cy:h*.51})
    const clip=Number(el('clip').value),duration=current.asset.clips[clip]?.duration||0
    if(play&&duration)seconds=(seconds+(lastFrame?Math.min(.09,(now-lastFrame)/1000):0))%duration
    lastFrame=now
    const stats=scene.draw(ctx,{clip,time:seconds,detail:look,clear:true,loop:false,mono:current.mesh&&el('mono').checked,smooth:!el('mono').checked,camera:view})
    if(current.toon)el('parts').textContent=stats.submitted+' / '+current.report.partLimit
    el('seek').disabled=clip===-1
    el('seek').value=duration?seconds/duration:0
    el('time').value=seconds.toFixed(2)+' / '+duration.toFixed(2)+' s'
    el('angle').textContent=Math.round(yaw)+'°  /  '+Math.round(pitch)+'° · '+stats.backend.toUpperCase()
    if(rotate||play&&duration)request()
    return
  }
  ctx.save()
  ctx.translate(w*.5,h*.85)
  ctx.scale(w*.31,h*.08)
  const shadow=ctx.createRadialGradient(0,0,0,0,0,1)
  shadow.addColorStop(0,'rgba(0,12,26,.32)');shadow.addColorStop(1,'rgba(0,12,26,0)')
  ctx.fillStyle=shadow
  ctx.fillRect(-1,-1,2,2)
  ctx.restore()
  const info=rig.draw(ctx,scene,view,0,'gloss')
  el('angle').textContent=Math.round(yaw)+'°  /  '+Math.round(pitch)+'° · '+info.backend.toUpperCase()
  if(rotate)request()
}
function reset(){
  stop()
  yaw=current?.mesh||current?.toon?-9:-21;pitch=current?.mesh||current?.toon?5:12;zoom=1;el('zoom').value='100'
  request()
}
function orbit(dx,dy){
  stop()
  yaw=((yaw+dx)%360+540)%360-180
  pitch=Math.max(-89,Math.min(89,pitch+dy))
  request()
}
el('orbit').onclick=()=>{
  if(rotate){stop();return}
  if(!rig)return
  rotate=true;last=0;el('orbit').setAttribute('aria-pressed','true');label('orbit','暂停','Pause')
  request()
}
el('zoom').oninput=()=>{zoom=+el('zoom').value/100;request()}
el('reset').onclick=reset
canvas.onpointerdown=e=>{
  if(!e.isPrimary)return
  stop()
  drag={id:e.pointerId,x:e.clientX,y:e.clientY}
  canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  orbit((e.clientX-drag.x)*.5,(e.clientY-drag.y)*.45)
  drag.x=e.clientX;drag.y=e.clientY
}
canvas.onlostpointercapture=()=>{drag=null}
canvas.onkeydown=e=>{
  if(e.code==='Space')el('orbit').click()
  else if(e.code==='Home')reset()
  else if(e.code==='ArrowLeft')orbit(-8,0)
  else if(e.code==='ArrowRight')orbit(8,0)
  else if(e.code==='ArrowUp')orbit(0,6)
  else if(e.code==='ArrowDown')orbit(0,-6)
  else return
  e.preventDefault()
}

function displayPhoto(index) {
  if(!current||!photo)return
  const rows=current.report.independent.rows,r=rows[index]
  for(const [i,c] of document.querySelectorAll('#compare canvas').entries()){
    const c2=c.getContext('2d')
    c2.drawImage(photo,16+i*264,84+index*296,256,256,0,0,256,256)
  }
  for(const [i,b] of document.querySelectorAll('.tabs button').entries())b.setAttribute('aria-pressed',String(i===index))
  label('test-info','方位 '+r.yaw+'° · 俯仰 '+r.pitch+'°　投影孔洞 '+r.sourceHoles+' → '+r.outputHoles+'　缺失 '+r.missed+' px · 多出 '+r.excess+' px'+(r.behind!==undefined?' · 后层偏差 '+pct(r.behind):'')+'　颜色平均误差 '+(r.meanColorError?.toFixed(2)??'—')+'/255',
    'Yaw '+r.yaw+'° · Pitch '+r.pitch+'° · Holes '+r.sourceHoles+' → '+r.outputHoles+' · Missing '+r.missed+
    ' px · Extra '+r.excess+' px'+(r.behind!==undefined?' · Recessed '+pct(r.behind):'')+
    ' · Mean color error '+(r.meanColorError?.toFixed(2)??'—')+'/255')
}
function code(){
  if(!current)return
  delete el('snippet').dataset.live
  if(current.toon){
    const clip=current.asset.clips.length?0:-1
    const style=look
    el('snippet').textContent=[
      "import { createToonPlayer } from './chuzhao3d.js'",
      "import asset from './toon.js'",'',
      "const player = createToonPlayer(asset, {width:480, height:352})",
      "export function draw(ctx, seconds) {",
      "  player.draw(ctx, {clear:true, clip:"+clip+", time:seconds, detail:'"+style+"',",
      "    camera:{yaw:-9, pitch:5, distance:840, zoom:1.25}})",
      "}","","export function unload() { player.dispose() }"
    ].join('\n')
    return
  }
  if(current.mesh){
    const clip=current.asset.clips.length?0:-1
    el('snippet').textContent=[
      "import { createMeshPlayer } from './chuzhao-mesh.js'",
      "import mesh from './mesh.js'",'',
      'const player = createMeshPlayer(mesh, {width:480, height:352})',
      'export function draw(ctx, seconds) {',
      '  player.draw(ctx, {clip:'+clip+', time:seconds, mono:'+el('mono').checked+', smooth:false})',
      '}','','export function unload() { player.dispose() }'
    ].join('\n')
    return
  }
  const visibility=el('mode').value
  el('snippet').textContent=[
    "import { createAssembly, createScene } from './chuzhao3d.js'",
    "import asset from './asset.js'",'',
    "const scene = createScene({ width: 480, height: 352, capacity: "+current.report.capacity+", visibility: '"+visibility+"' })",
    'const model = createAssembly(asset)','',
    'export function draw(ctx, seconds) {',
    '  model.draw(ctx, scene, { yaw: seconds * 25, pitch: 12, distance: 840, zoom: 1.26 }, seconds)',
    '}','','export function unload() { scene.dispose() }'
  ].join('\n')
}
function selected(){
  return {...current.asset,look}
}
function toonSource(data){
  return '// Chuzhao3D · articulated ellipsoid asset\nexport default '+JSON.stringify(data)+'\n'
}
function updateSize(){
  el('size').textContent=human(current.report.toon.jsBytes)
}
function show(data,image){
  current=data;photo=image
  current.framing=fitCamera(current.asset)
  const {asset,report:r}=data
  for(const [key,children] of Object.entries(defaults)){
    const node=el(key)
    messages.delete(node)
    delete node.dataset.live
    node.replaceChildren(...children)
  }
  el('format').selectedIndex=0
  route(data.mesh,data.toon)
  rig=data.mesh||data.toon?asset:createAssembly(asset)
  if(!data.mesh){
    el('budget').value=r.partLimit
    el('budget-value').value=r.partLimit
    el('capacity').hidden=r.partLimit<=144
  }
  if(data.toon){
    label('score-label','原版轮廓 IoU',
      'Initial IoU')
    label('unit','当前部件 / 上限',
      'Parts / limit')
    el('format').replaceChildren()
    for(const item of [['viewer','互动 HTML · 全部造型','Interactive HTML · All looks'],['posed','当前造型 GLB · 含动作','Animated GLB · Current look'],['model','当前造型 JS','Model JS · Current look'],['sdk','椭球 SDK · 含许可','Ellipsoid SDK + licenses'],
      ['toon','当前造型与动作 JSON','Look and clips JSON'],['source','基础部件 JSON','Base parts JSON'],['glb','基础部件静态 GLB','Static GLB · Base parts'],
      ['report','转换报告 JSON','Conversion report JSON'],['training','基础拟合对照 PNG','Base comparison PNG'],['check','原版四视角 PNG','4-view comparison PNG']])el('format').add(option(...item))
    label('help','下载当前造型 JS 和椭球 SDK。播放器用同一组椭球逐像素判断遮挡，按关节驱动部件，曲面颜色需要 Canvas 读写像素。',
      'Download the model JS and ellipsoid SDK. The player resolves visibility per pixel and moves parts with their joints. Surface colors require canvas pixel access.')
    label('limits','互动 HTML 保存全部可选造型。当前造型 GLB 会把椭球转为绑定到关节的标准网格，曲面标记转为贴图。基础 JSON 与静态 GLB 只导出初次拟合的形状和底色。',
      'Interactive HTML includes all looks. Animated GLB converts the current ellipsoids into a skinned mesh with texture maps. Base JSON and static GLB contain only the initial fit and base colors.')
    label('scope','原网格与原版颗粒在四个复核角度的初始姿态对照。后层偏差表示双方都有覆盖、但椭球表面偏深超过模型最长边 4% 的像素占比。切换外观不会重算数据，动作和局部细节仍需检查。',
      'Four views compare the mesh and grains at rest. Recessed pixels are covered in both views but lie more than 4% of the longest model dimension behind the mesh. Changing the look does not recalculate these scores. Check motion and fine details separately.')
    label('shade','原版颗粒 · 初始姿态',
      'Grains · Rest pose')
    const looks=el('looks')
    looks.hidden=!asset.maps.length
    function button(id){
      const b=document.createElement('button')
      b.dataset.look=id
      label(b,...names[id])
      b.setAttribute('aria-pressed',String(id===look))
      b.onclick=()=>{
        look=id
        for(const key of looks.children)key.setAttribute('aria-pressed',String(key===b))
        updateSize()
        code();request()
      }
      looks.append(b)
    }
    button('plain');button('grain')
    el('controls').hidden=!asset.clips.length
    for(const [i,c] of asset.clips.entries())el('clip').add(new Option(c.name,i))
    el('clip').add(option(-1,'初始姿态','Rest pose'))
    el('clip').value=asset.clips.length?'0':'-1'
    changeClip()
  }
  if(data.mesh){
    label('unit','适配三角形',
      'Output triangles')
    label('size-title','导出 GLB',
      'GLB size')
    el('format').replaceChildren()
    const items=[['glb',r.animations.length?'GLB · 含动画':'网格 GLB',r.animations.length?'Animated GLB':'Mesh GLB'],['viewer','独立互动 HTML','Interactive HTML'],['model','网格模型 JS','Mesh JS'],['sdk','网格播放器 JS · 含许可','Mesh player JS + licenses'],
      ['source','播放器数据 JSON','Player data JSON'],['report','转换报告 JSON','Conversion report JSON']]
    if(image)items.push(['check','四视角对照 PNG','4-view comparison PNG'])
    for(const item of items)el('format').add(option(...item))
    label('help','配套下载网格模型 JS 和播放器 JS。网页与眼镜共用同一套姿态计算和深度测试。播放器需要 Wasm 和 Canvas 像素读写支持。',
      'Download both mesh JS and player JS. The same pose calculations and depth tests run on the web and glasses. The player requires Wasm and canvas pixel access.')
    label('limits','播放器使用基础贴图、四权重蒙皮和逐像素深度，覆盖目标画布。GLB 保留更多材质信息，建议在 Blender 继续编辑。模型 JS 为 '+human(r.assetModuleBytes)+'，眼镜端建议从 2,000 面和 256 px 贴图开始实测。',
      'The mesh player covers the canvas and uses base textures, four weights and per-pixel depth. Edit the GLB in Blender for more material detail. Model JS takes '+human(r.assetModuleBytes)+'. On glasses, start with 2,000 triangles and 256 px textures.')
    label('scope','四个机位用相同的静态姿态和相机，比较减面前后网格的轮廓和颜色。参考贴图长边最多 1,024 px。动画、材质效果和运行帧率需另行检查。',
      'Four cameras compare mesh silhouettes and colors before and after reduction in the same pose. Reference textures are capped at 1,024 px. Check animation, materials and speed separately.')
    label('shade','基础颜色 · 同一播放器',
      'Base colors · Same player')
    el('controls').hidden=!asset.clips.length
    for(const [i,clip] of asset.clips.entries())el('clip').add(new Option(clip.name,i))
    el('clip').add(option(-1,'原始姿态','Rest pose'))
    el('clip').value=asset.clips.length?'0':'-1'
    if(asset.clips.length)changeClip()
  }
  if(data.toon)label('stage-id','Q  /  椭球 · '+asset.clips.length+' / '+r.toon.inputClips+' 段动作',
    'ELLIPSOIDS · '+asset.clips.length+' / '+r.toon.inputClips+' CLIPS')
  else if(data.mesh)label('stage-id','MESH / '+r.joints+' 关节 · '+r.animations.length+' 动作',
    'MESH / '+r.joints+' JOINTS · '+r.animations.length+' CLIPS')
  else{
    const id=(example?'01 / EXAMPLE':'02 / YOUR MODEL')+' · '+r.groups
    label('stage-id',id+' 组',id+' GROUPS')
  }
  if(!example)label('model-name',asset.name)
  else if(file.name==='reef.glb')label('model-name','橘海游鱼','Reef fish')
  else label('model-name','深潜号','Submersible')
  el('tris').textContent=r.source.triangles.toLocaleString('en-US')
  el('parts').textContent=data.mesh?r.triangles.toLocaleString('en-US'):r.parts+' / '+r.partLimit
  if(r.independent)label('iou',pct(r.independent.iou))
  else label('iou','未测','N/A')
  el('size').textContent=human(data.mesh?r.glbBytes:r.assetModuleBytes)
  if(data.toon)updateSize()
  el('save').disabled=false
  el('review').hidden=false
  const alert=r.status==='review'
  label('result',alert?'需要复核':'通过默认检查',alert?'Review needed':'Default checks passed')
  el('result').dataset.alert=String(alert)
  const reasons=new Set([...r.reviewReasons,...r.warnings].map(s=>s.split(':')[0]))
  const list=el('warnings')
  list.replaceChildren()
  for(const key of reasons){
    const p=document.createElement('div')
    label(p,...(notes[key]||[key]))
    list.append(p)
  }
  const tabs=document.querySelector('.tabs')
  tabs.replaceChildren()
  el('views').hidden=!image
  if(!image){code();reset();status('已完成。未生成原始网格对照。','Done. No mesh comparison was generated.');return}
  let priority=0
  for(const [i,row] of r.independent.rows.entries()){
    const b=document.createElement('button')
    const score=(i+1)+' · '+pct(row.iou)
    label(b,'机位 '+score,'View '+score)
    b.onclick=()=>displayPhoto(i)
    tabs.append(b)
    if(row.iou<r.independent.rows[priority].iou)priority=i
  }
  if (r.training?.changedHoles && !r.independent.changedHoles) {
    const p=document.createElement('div')
    label(p,'差异出现在拟合机位，请下载八视角对照 PNG 查看。','Differences were found in the fitting views. Check the eight-view PNG.')
    list.append(p)
  }
  const changed=r.independent.rows.findIndex(v=>v.sourceHoles!==v.outputHoles)
  displayPhoto(changed>=0?changed:priority)
  code();reset()
  status(alert?'已完成。请查看下方的复核提示。':'转换完成，可下载模型。',
    alert?'Done. Review the notes below.':'Conversion complete. Ready to save.')
}
function fail(msg,checkInput=false) {
  const zh=msg.replace('Expected a complete GLB 2.0 file','需要完整的 GLB 2.0 文件。')
    .replace('No triangles in the selected scene','模型中没有三角形。')
    .replace('Draco compression requires the CLI or an uncompressed GLB.','此文件使用了 Draco 压缩。请改用命令行工具或重新导出未压缩的 GLB。')
    .replace('The browser accepts a single GLB up to 48 MiB.','浏览器接受 48 MiB 以内的独立 GLB。')
    .replace('Use a recent Chrome browser or the CLI for local conversion.','当前浏览器缺少本地转换所需的功能。请使用新版 Chrome 或命令行工具。')
    .replace('Could not start the converter. Check browser settings.','无法启动转换器，请检查浏览器设置。')
  cancel();discard()
  label('model-name','未能适配','Conversion failed')
  label('stage-id','GLB   /   CHECK INPUT')
  status((checkInput?'请检查模型文件。':'')+zh,(checkInput?'Check the file. ':'')+msg,true)
}
function run(){
  if(!file)return
  cancel();stop();discard()
  const ticket=token
  for(const id of ['route','triangles','tex','budget-value'])el(id).disabled=true
  el('loader').hidden=false;el('run').disabled=true;el('budget').disabled=true;el('mode').disabled=true
  label('operation','正在准备本地转换器','Starting local converter')
  status('正在处理 '+file.name,'Processing '+file.name)
  try{
    if(!window.Worker||!window.OffscreenCanvas||!window.crypto?.subtle)throw new Error('Use a recent Chrome browser or the CLI for local conversion.')
    workerURL=URL.createObjectURL(new Blob([workerText],{type:'text/javascript'}))
    worker=new Worker(workerURL)
    worker.onerror=e=>{if(ticket===token)fail(e.message||'Could not start the converter. Check browser settings.')}
    worker.onmessage=async({data})=>{
      if(ticket!==token)return
      if(data.step){label('operation',...(steps[data.step]||[data.step]));return}
      if(data.error){fail(data.error,true);return}
      try{
        const image=data.images[1]?await createImageBitmap(data.images[1]):null
        if(ticket!==token){image?.close();return}
        endJob()
        show(data,image)
      }catch(e){fail(e.message)}
    }
    worker.postMessage({file,route:el('route').value,options:{triangles:+el('triangles').value,texture:+el('tex').value,mode:el('mode').value,parts:customBudget||el('route').value==='parts'?Number(el('budget').value):undefined}})
  } catch(e){fail(e.message)}
}
function choose(f,isDemo=false){
  if(!f)return
  if(!/\.glb$/i.test(f.name)||!f.size||f.size>48*1024*1024){
    status('请选择 48 MiB 以内的非空 GLB 文件。','Choose a nonempty GLB up to 48 MiB.',true)
    return
  }
  if(!isDemo&&example&&el('route').value==='auto'){
    el('triangles').value='12000';el('tex').value='1024'
  }
  if(isDemo){customBudget=false;el('mode').value='depth'}
  file=f;example=isDemo
  el('capacity').hidden=Number(el('budget').value)<=144
  el('filename').textContent=f.name+' · '+human(f.size)
  run()
}
el('choose').onclick=()=>el('file').click()
el('file').onchange=e=>{choose(e.target.files?.[0]);e.target.value=''}
el('fish').onclick=()=>{
  el('route').value='auto';el('mono').checked=false
  el('triangles').value='2000';el('tex').value='256'
  choose(sample(true),true)
}
el('demo').onclick=()=>{el('triangles').value='12000';el('tex').value='1024';el('route').value='auto';el('mono').checked=false;el('budget').value='96';el('budget-value').value='96';el('mode').value='depth';choose(sample(),true)}
el('run').onclick=run
el('route').onchange=()=>{
  route(el('route').value==='mesh'||el('route').value==='auto'&&current?.mesh)
  run()
}
for(const id of ['triangles','tex'])el(id).onchange=()=>{
  if(current?.mesh){
    const stale=+el('triangles').value!==current.report.triangleTarget||+el('tex').value!==current.report.textureLimit
    el('save').disabled=stale
    status(stale?'参数已变更，请重新适配后下载。':'当前结果与参数一致。',
      stale?'Settings changed. Convert again before saving.':'The result matches the current settings.')
  }
}
el('cancel').onclick=()=>{cancel();discard();label('stage-id','GLB / IDLE');label('model-name','已取消','Canceled');status('已停止转换，可重新开始。','Canceled. Ready to restart.')}
el('budget-value').onchange=e=>{
  el('budget').value=String(Math.max(1,Math.min(1024,Math.round(Number(e.target.value)||1))))
  el('budget').dispatchEvent(new Event('input'))
}
for(const b of document.querySelectorAll('#quick button'))b.onclick=()=>{
  if(el('budget').disabled)return
  el('budget').value=b.dataset.budget
  el('budget').dispatchEvent(new Event('input'))
}
el('budget').oninput=e=>{
  customBudget=true
  el('budget-value').value=e.target.value
  el('capacity').hidden=Number(e.target.value)<=144
  if(current){
    const stale=Number(e.target.value)!==current.report.partLimit
    el('save').disabled=stale
    status(stale?'上限已变更，请重新适配后下载。':'当前结果与上限一致。',
      stale?'Part limit changed. Convert again before saving.':'The result matches the current limit.')
  }
}
el('mode').onchange=()=>{code();request()}
window.addEventListener('dragover',e=>{e.preventDefault();el('choose').classList.add('over')})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)el('choose').classList.remove('over')})
window.addEventListener('drop',e=>{
  e.preventDefault()
  el('choose').classList.remove('over')
  if(e.dataTransfer.files.length!==1){status('每次请选择一个 GLB 文件。','Choose one GLB at a time.',true);return}
  choose(e.dataTransfer.files[0])
})
function download(name,blob){
  const url=URL.createObjectURL(blob)
  urls.add(url)
  const link=document.createElement('a')
  link.href=url;link.download=name
  document.body.append(link);link.click();link.remove()
  setTimeout(()=>releaseUrl(url),3000)
}
el('sample-fish').onclick=()=>download('reef.glb',sample(true))
el('sample').onclick=()=>download('dive.glb',sample())
function saveGLB(asset){
  const ticket=token
  const style=look
  const [zh,en]=names[look]
  el('save').disabled=true
  status('正在导出「'+zh+'」','Exporting '+en)
  const finish=()=>{
    endJob()
    if(current&&!current.mesh)el('save').disabled=Number(el('budget').value)!==current.report.partLimit
  }
  try{
    workerURL=URL.createObjectURL(new Blob([workerText],{type:'text/javascript'}))
    worker=new Worker(workerURL)
    worker.onerror=e=>{if(ticket!==token)return;finish();status(e.message||'导出未完成。',e.message||'Export incomplete.',true)}
    worker.onmessage=({data})=>{
      if(ticket!==token)return
      finish()
      if(data.error){status('导出失败。'+data.error,'Export failed. '+data.error,true);return}
      download('ellipsoids-'+style+'.glb',new Blob([data.bytes],{type:'model/gltf-binary'}))
      const {parts,animations,bytes}=data.info
      status(zh+' · '+parts+' 件 · '+animations+' 段动作 · '+human(bytes),
        en+' · '+parts+' parts · '+animations+' clips · '+human(bytes))
    }
    worker.postMessage({route:'export',asset,options:{style}})
  }catch(e){finish();status(e.message,e.message,true)}
}
el('save').onclick=()=>{
  if(!current||el('save').disabled||worker)return
  const {asset,images,glb,report}=current
  if(current.toon&&el('format').value==='posed'){saveGLB(asset);return}
  const json=data=>new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'})
  const files={
    model:()=>['asset.js',new Blob(['// Chuzhao3D · local static asset\nexport default '+JSON.stringify(asset)+'\n'],{type:'text/javascript'})],
    sdk:()=>['chuzhao3d.js',new Blob([el('runtime').textContent],{type:'text/javascript'})],
    source:()=>['asset.json',json(current.source)],report:()=>['report.json',json(report)],
    glb:()=>['adapted.glb',new Blob([glb],{type:'model/gltf-binary'})],
    training:()=>['comparison.png',images[0]],check:()=>['validation.png',images[1]]
  }
  if(current.toon){
    const lib=el('runtime').textContent
    files.model=()=>['toon.js',new Blob([toonSource(selected())],{type:'text/javascript'})]
    files.toon=()=>['toon.json',json(selected())]
    files.viewer=()=>['viewer.html',new Blob([viewerHTML({...asset,look},lib,document.documentElement.lang)],{type:'text/html'})]
  }
  if(current.mesh){
    const lib=el('mesh-runtime').textContent
    files.model=()=>['mesh.js',new Blob([moduleSource(asset)],{type:'text/javascript'})]
    files.sdk=()=>['chuzhao-mesh.js',new Blob([lib],{type:'text/javascript'})]
    files.source=()=>['mesh.json',json(asset)]
    files.viewer=()=>['viewer.html',new Blob([viewerHTML(asset,lib,document.documentElement.lang)],{type:'text/html'})]
  }
  download(...files[el('format').value]())
}
new ResizeObserver(resize).observe(canvas)
new IntersectionObserver(([e])=>{visible=e.isIntersecting;last=lastFrame=0;request()}).observe(canvas)
document.addEventListener('visibilitychange',()=>{last=lastFrame=0;request()})
window.addEventListener('pagehide',()=>{
  if(raf)cancelAnimationFrame(raf)
  raf=0;stop();cancel();discard()
  for(const url of urls)releaseUrl(url)
})
window.addEventListener('pageshow',e=>{if(e.persisted&&file)run()})
resize()
choose(sample(),true)
