import {fitCamera} from '../framing.mjs'
import {createAssembly,createScene,createToonPlayer} from '../../../chuzhao3d.js'
import {createMeshPlayer} from '../mesh/player.mjs'
import {viewerHTML} from '../mesh/standalone.mjs'
import {moduleSource} from '../mesh/module.mjs'
const el=id=>document.getElementById(id)
if(location.protocol!=='file:')el('gallery').href='./compare.html'
const canvas=el('view'),ctx=canvas.getContext('2d',{willReadFrequently:true})
const workerText=el('worker-source').textContent
const sample=(fish=false)=>new File([Uint8Array.from(atob(el(fish?'fish-data':'sample-data').textContent),c=>c.charCodeAt(0))],fish?'reef.glb':'dive.glb',{type:'model/gltf-binary'})
const human=n=>n>=1048576?(n/1048576).toFixed(2)+' MiB':(n/1024).toFixed(1)+' KiB'
const pct=x=>(x*100).toFixed(1)+'%'
const modes={depth:'精确',contour:'均衡',painter:'极速'}
const steps={surface:'把颜色贴到椭球表面，绑定关节',decimate:'按目标面数精简网格',texture:'重采样内嵌贴图',skin:'绑定骨骼和动作',reference:'记录原始网格的四个视角',read:'读取网格和贴图',fit:'拆分部件，拟合几何',refine:'从八个角度调整轮廓',verify:'换四个角度复核',export:'生成模型和报告'}
let scene,rig,current,photo,file,worker,workerURL,token=0,example=true
let yaw=-21,pitch=12,zoom=1,rotate=false,last=0,raf=0,drag,visible=true
let play=false,seconds=0,lastFrame=0,look='grain',customBudget=false
const defaults=Object.fromEntries(['scope','shade','help','limits','unit','size-title','format','score-label'].map(k=>[k,el(k).innerHTML]))
const names={plain:'单色部件',grain:'原版颗粒'}
function route(mesh,toon=false){
  el('static-controls').hidden=toon
  el('part-options').hidden=mesh
  el('mesh-options').hidden=!mesh
  el('route-tip').textContent=mesh?'独立三角网格播放器，用于对照原有贴图和蒙皮。':toon?'原版颗粒保留曲面颜色和关节动作。默认上限 1,024 件，可手动调低。':'静态部件使用单色底色。选择「原版颗粒」可启用曲面颜色和关节动作。'
}
function playing(value){
  play=!!value
  lastFrame=0
  el('play').textContent=play?'暂停':'播放'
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
  for(const k of ['size','iou','parts','tris'])el(k).textContent='—'
  ctx.clearRect(0,0,canvas.width,canvas.height)
  for(const c of document.querySelectorAll('#compare canvas'))c.getContext('2d').clearRect(0,0,c.width,c.height)
  el('snippet').textContent='// 完成适配后生成接入代码'
}
function status(text,error=false){
  el('state').textContent=text
  el('state').dataset.error=String(error)
}
function stop(){
  rotate=false;last=0
  el('orbit').setAttribute('aria-pressed','false')
  el('orbit').textContent='环绕'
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
  rotate=true;last=0;el('orbit').setAttribute('aria-pressed','true');el('orbit').textContent='暂停'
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

const notes={
  SKIN_WEIGHTS_INFERRED:'部分顶点的骨骼权重无效，已用相邻三角形的有效权重估算。动作需要复核。',
  RIGID_PART_ANIMATION:'每个椭球跟随一个主要关节。关节急转时，局部可能露缝或相交。',
  SCALE_FROZEN:'变比缩放、零尺度或样条缩放轨道未导入。',
  EMPTY_CLIP_SKIPPED:'部分动作没有可播放的椭球轨道，已跳过。',
  DEEP_SURFACE_GAPS:'有些部位比原表面更靠后，可能从缝隙看到了后层。',
  SURFACE_BUDGET:'曲面贴图分辨率按总像素预算缩小，极小区域可能只保留底色。',
  TRIANGLE_TARGET_EXCEEDED:'为保留网格接缝或独立零件，输出面数超过目标。请以实际面数为准。',
  FOUR_WEIGHTS_IN_PLAYER:'每个顶点只采用前四个骨骼权重。',
  INSTANCES_IN_GLB_ONLY:'多实例变换只保留在 GLB。当前播放器仅显示基础网格。',
  BLEND_AS_MASK_IN_PLAYER:'半透明在播放器中采用透明度裁切。GLB 保留原材质。',
  MORPH_IN_GLB_ONLY:'形变及其动画轨道保留在 GLB 中。当前播放器演示骨骼与节点动作。',
  ANIMATION_TARGET_SKIPPED:'部分动画目标未在预览中显示。',
  REFERENCE_SIZE_LIMIT:'原网格超过对照内存预算，本次未生成复核图。请在建模软件检查导出。',
  EXTENDED_FRAME_QUEUE:'已启用 1024 件 Wasm 队列，请配套使用新版 SDK。眼镜端优先尝试 144 件以内。',
  LOW_HELD_OUT_IOU:'复核角度合并后的重合度低于 90%，可尝试提高部件上限。',
  POOR_SINGLE_VIEW:'个别角度的轮廓差异明显，请逐角度查看。',
  PROJECTED_HOLES_CHANGED:'有视角出现开口封闭或额外空隙，请对照原网格。',
  HIGH_COLOR_ERROR:'底色偏差较大，建议检查材质和贴图。',
  COMPONENT_BUDGET:'预算不足，有独立零件未保留。报告列出了具体名称。',
  UNRESOLVED_GEOMETRY:'存在无法解析的细碎部件，请查看报告。',
  TEXTURE_TO_PART_COLORS:'贴图已提取为部件底色，文字与纹理细节可能丢失。',
  GROUPS_MERGED:'为满足眼镜端的 8 组限制，已合并部分变换组。',
  OPEN_OR_THIN_SURFACE:'含有薄面或未封闭的几何体，建议查看侧面。',
  STATIC_POSE_ONLY:'只转换静态姿态，原动画未保留。',
  SKIN_BASE_MESH_ONLY:'使用蒙皮初始姿态，骨骼动作未保留。',
  MORPH_BASE_MESH_ONLY:'形变目标未随基础网格导入。',
  DEFAULT_SCENE_ONLY:'只读取 glTF 默认场景。',
  NO_UV:'找不到纹理坐标，已改用底色。',
  TEXTURE_DECODE_SKIPPED:'有纹理尺寸过大或无法解码，已改用底色。',
  POINTS_OR_LINES_SKIPPED:'已忽略点和线图元。',
  ADAPTIVE_GRID_LIMIT:'为控制内存占用，部分零件使用了较小的拟合网格。',
  ALPHA_APPROXIMATED:'透明与裁切材质仅近似保留。',
  MATERIAL_APPROXIMATION:'高阶材质效果简化为基础颜色和透明度。'
}
function displayPhoto(index) {
  if(!current||!photo)return
  const rows=current.report.independent.rows,r=rows[index]
  for(const [i,c] of document.querySelectorAll('#compare canvas').entries()){
    const c2=c.getContext('2d')
    c2.drawImage(photo,16+i*264,84+index*296,256,256,0,0,256,256)
  }
  for(const [i,b] of document.querySelectorAll('.tabs button').entries())b.setAttribute('aria-pressed',String(i===index))
  el('test-info').textContent='方位 '+r.yaw+'° · 俯仰 '+r.pitch+'°　投影孔洞 '+r.sourceHoles+' → '+r.outputHoles+'　缺失 '+r.missed+' px · 多出 '+r.excess+' px'+(r.behind!==undefined?' · 后层偏差 '+pct(r.behind):'')+'　颜色平均误差 '+(r.meanColorError?.toFixed(2)??'—')+'/255'
}
function code(){
  if(!current)return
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
  for(const [key,value] of Object.entries(defaults))el(key).innerHTML=value
  route(data.mesh,data.toon)
  rig=data.mesh||data.toon?asset:createAssembly(asset)
  if(!data.mesh){
    el('budget').value=r.partLimit
    el('budget-value').value=r.partLimit
    el('capacity').hidden=r.partLimit<=144
  }
  if(data.toon){
    el('score-label').textContent='原版轮廓 IoU'
    el('unit').textContent='当前部件 / 上限'
    el('format').replaceChildren()
    for(const [k,name] of [['viewer','互动 HTML · 全部造型'],['posed','当前造型 GLB · 含动作'],['model','当前造型 JS'],['sdk','椭球 SDK · 含许可'],
      ['toon','当前造型与动作 JSON'],['source','基础部件 JSON'],['glb','基础部件静态 GLB'],
      ['report','转换报告 JSON'],['training','基础拟合对照 PNG'],['check','原版四视角 PNG']])el('format').add(new Option(name,k))
    el('help').textContent='下载当前造型 JS 和椭球 SDK。播放器用同一组椭球逐像素判断遮挡，按关节驱动部件，曲面颜色需要 Canvas 读写像素。'
    el('limits').textContent='互动 HTML 保存全部可选造型。当前造型 GLB 会把椭球转为绑定到关节的标准网格，曲面标记转为贴图。基础 JSON 与静态 GLB 只导出初次拟合的形状和底色。'
    el('scope').textContent='原网格与原版颗粒在四个复核角度的初始姿态对照。后层偏差表示双方都有覆盖、但椭球表面偏深超过模型最长边 4% 的像素占比。切换外观不会重算数据，动作和局部细节仍需检查。'
    el('shade').textContent='原版颗粒 · 初始姿态'
    const looks=el('looks')
    looks.hidden=!asset.maps.length
    function button(id){
      const b=document.createElement('button')
      b.dataset.look=id
      b.textContent=names[id]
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
    el('clip').add(new Option('初始姿态',-1))
    el('clip').value=asset.clips.length?'0':'-1'
    changeClip()
  }
  if(data.mesh){
    el('unit').textContent='适配三角形'
    el('size-title').textContent='导出 GLB'
    el('format').replaceChildren()
    const items=[['glb',r.animations.length?'GLB · 含动画':'网格 GLB'],['viewer','独立互动 HTML'],['model','网格模型 JS'],['sdk','网格播放器 JS · 含许可'],
      ['source','播放器数据 JSON'],['report','转换报告 JSON']]
    if(image)items.push(['check','四视角对照 PNG'])
    for(const [k,name] of items)el('format').add(new Option(name,k))
    el('help').textContent='配套下载网格模型 JS 和播放器 JS。网页与眼镜共用同一套姿态计算和深度测试。播放器需要 Wasm 和 Canvas 像素读写支持。'
    el('limits').textContent='播放器使用基础贴图、四权重蒙皮和逐像素深度，覆盖目标画布。GLB 保留更多材质信息，建议在 Blender 继续编辑。模型 JS 为 '+human(r.assetModuleBytes)+'，眼镜端建议从 2,000 面和 256 px 贴图开始实测。'
    el('scope').textContent='四个机位用相同的静态姿态和相机，比较减面前后网格的轮廓和颜色。参考贴图长边最多 1,024 px。动画、材质效果和运行帧率需另行检查。'
    el('shade').textContent='基础颜色 · 同一播放器'
    el('controls').hidden=!asset.clips.length
    for(const [i,clip] of asset.clips.entries())el('clip').add(new Option(clip.name,i))
    el('clip').add(new Option('原始姿态',-1))
    el('clip').value=asset.clips.length?'0':'-1'
    if(asset.clips.length)changeClip()
  }
  el('stage-id').textContent=data.toon?'Q  /  椭球 · '+asset.clips.length+' / '+r.toon.inputClips+' 段动作':data.mesh?'MESH   /   '+r.joints+' 关节 · '+r.animations.length+' 动作':(example?'01   /   EXAMPLE':'02   /   YOUR MODEL')+'   ·   '+r.groups+' 组'
  el('model-name').textContent=example?(file.name==='reef.glb'?'橘海游鱼':'深潜号'):asset.name
  el('tris').textContent=r.source.triangles.toLocaleString('en-US')
  el('parts').textContent=data.mesh?r.triangles.toLocaleString('en-US'):r.parts+' / '+r.partLimit
  el('iou').textContent=r.independent?pct(r.independent.iou):'未测'
  el('size').textContent=human(data.mesh?r.glbBytes:r.assetModuleBytes)
  if(data.toon)updateSize()
  el('save').disabled=false
  el('review').hidden=false
  const alert=r.status==='review'
  el('result').textContent=alert?'需要复核':'通过默认检查'
  el('result').dataset.alert=String(alert)
  const reasons=new Set([...r.reviewReasons,...r.warnings].map(s=>s.split(':')[0]))
  const list=el('warnings')
  list.replaceChildren()
  for(const key of reasons){
    const p=document.createElement('div')
    p.textContent=notes[key]||key
    list.append(p)
  }
  const tabs=document.querySelector('.tabs')
  tabs.replaceChildren()
  el('views').hidden=!image
  if(!image){code();reset();status('已完成。未生成原始网格对照。');return}
  let priority=0
  for(const [i,row] of r.independent.rows.entries()){
    const b=document.createElement('button')
    b.textContent='机位 '+(i+1)+' · '+pct(row.iou)
    b.onclick=()=>displayPhoto(i)
    tabs.append(b)
    if(row.iou<r.independent.rows[priority].iou)priority=i
  }
  if (r.training?.changedHoles && !r.independent.changedHoles) {
    const p=document.createElement('div')
    p.textContent='差异出现在拟合机位，请下载八视角对照 PNG 查看。'
    list.append(p)
  }
  const changed=r.independent.rows.findIndex(v=>v.sourceHoles!==v.outputHoles)
  displayPhoto(changed>=0?changed:priority)
  code();reset()
  status(alert?'已完成。请查看下方的复核提示。':'转换完成，可下载模型。')
}
function fail(msg) {
  msg=msg.replace('Expected a complete GLB 2.0 file','需要完整的 GLB 2.0 文件。').replace('No triangles in the selected scene','模型中没有三角形。')
  cancel();discard()
  el('model-name').textContent='未能适配'
  el('stage-id').textContent='GLB   /   CHECK INPUT'
  status(msg,true)
}
function run(){
  if(!file)return
  cancel();stop();discard()
  const ticket=token
  for(const id of ['route','triangles','tex','budget-value'])el(id).disabled=true
  el('loader').hidden=false;el('run').disabled=true;el('budget').disabled=true;el('mode').disabled=true
  el('operation').textContent='正在准备本地转换器'
  status('正在处理 '+file.name)
  try{
    if(!window.Worker||!window.OffscreenCanvas||!window.crypto?.subtle)throw new Error('当前浏览器缺少本地转换所需的功能。请使用新版 Chrome 或命令行工具。')
    workerURL=URL.createObjectURL(new Blob([workerText],{type:'text/javascript'}))
    worker=new Worker(workerURL)
    worker.onerror=e=>{if(ticket===token)fail(e.message||'无法启动转换器，请检查浏览器设置。')}
    worker.onmessage=async({data})=>{
      if(ticket!==token)return
      if(data.step){el('operation').textContent=steps[data.step];return}
      if(data.error){fail('请检查模型文件。'+data.error);return}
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
    status('请选择 48 MiB 以内的非空 GLB 文件。',true)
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
    status(stale?'参数已变更，请重新适配后下载。':'当前结果与参数一致。')
  }
}
el('cancel').onclick=()=>{cancel();discard();el('stage-id').textContent='GLB / IDLE';el('model-name').textContent='已取消';status('已停止转换，可重新开始。')}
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
    status(stale?'上限已变更，请重新适配后下载。':'当前结果与上限一致。')
  }
}
el('mode').onchange=()=>{code();request()}
window.addEventListener('dragover',e=>{e.preventDefault();el('choose').classList.add('over')})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)el('choose').classList.remove('over')})
window.addEventListener('drop',e=>{
  e.preventDefault()
  el('choose').classList.remove('over')
  if(e.dataTransfer.files.length!==1){status('每次请选择一个 GLB 文件。',true);return}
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
  const label=names[look]
  el('save').disabled=true
  status('正在导出「'+label+'」')
  const finish=()=>{
    endJob()
    if(current&&!current.mesh)el('save').disabled=Number(el('budget').value)!==current.report.partLimit
  }
  try{
    workerURL=URL.createObjectURL(new Blob([workerText],{type:'text/javascript'}))
    worker=new Worker(workerURL)
    worker.onerror=e=>{if(ticket!==token)return;finish();status(e.message||'导出未完成。',true)}
    worker.onmessage=({data})=>{
      if(ticket!==token)return
      finish()
      if(data.error){status('导出失败。'+data.error,true);return}
      download('ellipsoids-'+style+'.glb',new Blob([data.bytes],{type:'model/gltf-binary'}))
      status(label+' · '+data.info.parts+' 件 · '+data.info.animations+' 段动作 · '+human(data.info.bytes))
    }
    worker.postMessage({route:'export',asset,options:{style}})
  }catch(e){finish();status(e.message,true)}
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
    files.viewer=()=>['viewer.html',new Blob([viewerHTML({...asset,look},lib)],{type:'text/html'})]
  }
  if(current.mesh){
    const lib=el('mesh-runtime').textContent
    files.model=()=>['mesh.js',new Blob([moduleSource(asset)],{type:'text/javascript'})]
    files.sdk=()=>['chuzhao-mesh.js',new Blob([lib],{type:'text/javascript'})]
    files.source=()=>['mesh.json',json(asset)]
    files.viewer=()=>['viewer.html',new Blob([viewerHTML(asset,lib)],{type:'text/html'})]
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
