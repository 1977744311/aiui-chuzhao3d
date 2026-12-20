import {fitCamera} from '../framing.mjs'
// An offline viewer with embedded data, generated on request. Untrusted names
// stay in a JSON script block and in textContent, never in executable code.
export function viewerHTML(asset,runtime) {
  const json=JSON.stringify(asset).replaceAll('<','\\u003c')
  const toon=asset.format==='chuzhao3d/toon-1'
  const entry=toon?'createToonPlayer':'createMeshPlayer'
  const api=runtime.replace(/export\s*\{[^{}]+\};?/,'')
  if(api.includes('</script')||!api.includes('function '+entry+'(')||api===runtime)throw new Error('Unexpected player module')
  const choices=toon&&asset.maps.length?`<div class="choices" aria-label="椭球外观">
    <button data-look="plain" aria-pressed="false">单色部件</button>
    <button data-look="grain" aria-pressed="true">原版颗粒</button>
    <span>切换保留当前机位和动作</span>
  </div>`:''
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:">
<title>Chuzhao3D · 模型回放</title><link rel="icon" href="data:,">
<style>
*{box-sizing:border-box}body{background:#f8f6ef;color:#183347;font:16px/1.5 system-ui;margin:auto;padding:clamp(14px,3vw,36px);max-width:1100px}
header,section,footer{display:flex;gap:15px;align-items:center;flex-wrap:wrap}header{justify-content:space-between;margin-bottom:22px}
header b{font-size:24px;letter-spacing:-1px}i{color:#d04420;font-style:normal}small{font:600 12px monospace;color:#216764}
main{position:relative;background:radial-gradient(ellipse,#35586a,#0c263b);border-radius:20px;height:clamp(340px,67vh,790px);overflow:hidden}
canvas{width:100%;height:100%;display:block;cursor:grab;touch-action:none}canvas:active{cursor:grabbing}
#name{font-weight:600;letter-spacing:.01em;color:#eeffff;background:#152e3e88;padding:5px 12px;border-radius:9px;position:absolute;left:16px;top:18px;max-width:80%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;pointer-events:none}
section{margin:17px 0}button,select{padding:10px 14px;font:inherit;border:1px solid #bccbc8;border-radius:10px;background:white;color:inherit;cursor:pointer;max-width:100%}
button:hover{border-color:#19746c}#play{background:#b93914;border-color:#b93914;color:white;min-width:76px}
input{accent-color:#ce441b;flex:1;min-width:85px}
output{font:14px monospace}footer{padding-top:15px;border-top:1px solid #ccdad7;color:#50696e;font-size:14px;justify-content:space-between}
[hidden]{display:none!important}@media(max-width:580px){select{width:100%}body{font-size:14px}main{height:60dvh}section{gap:9px}#name{font-size:12px}}
.choices{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:0 0 15px}
.choices button{padding:7px 16px;font-size:14px;border-radius:38px}.choices button[aria-pressed=true]{color:white;background:#105f62;border-color:#105f62}
.choices span{margin-left:auto;color:#52696d;font-size:13px}
@media(max-width:680px){.choices span{display:none}.choices button{padding:6px 9px;font-size:13px}main{height:55dvh}}
</style><header><b>Chuzhao<i>3D</i></b><small id="meta"></small></header>
${choices}<main><canvas id="canvas" tabindex="0" aria-label="模型。拖动环绕，空格暂停。"></canvas><div id="name"></div></main>
<section><select id="clip" aria-label="动作"></select><button id="play">暂停</button>
<input id="seek" aria-label="动作进度" type="range" min="0" max="1" step=".001" value="0">
<output id="time"></output><button id="orbit">环绕</button><button id="reset">复位</button></section>
<footer><span>拖动旋转 · 滚轮缩放 · 空格播放或暂停</span><small>LOCAL &nbsp; / &nbsp; WASM + CANVAS 2D</small></footer>
<script id="data" type="application/json">${json}</scr`+`ipt>
<script>
const Player=(()=>{
${api}
return ${entry}})()
const toon=${toon},framing=${fitCamera(asset)}
let detail='grain'
const get=id=>document.getElementById(id),canvas=get('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:toon})
const asset=JSON.parse(get('data').textContent)
get('data').remove()
get('name').textContent=asset.name; document.title=asset.name+' · Chuzhao3D'
get('meta').textContent=(toon?asset.slots.length.toLocaleString()+' 椭球':asset.surfaces.reduce((n,s)=>n+s.triangles,0).toLocaleString()+' TRI')+'   /   '+asset.clips.length+' CLIPS'
for(const b of document.querySelectorAll('[data-look]'))b.onclick=()=>{
  detail=b.dataset.look
  for(const v of document.querySelectorAll('[data-look]'))v.setAttribute('aria-pressed',String(v===b))
  request()
}
const select=get('clip'),slider=get('seek')
for(const [i,c] of asset.clips.entries())select.add(new Option(c.name,i))
if(toon){select.add(new Option('初始姿态',-1));select.value='-1';get('play').textContent='播放'}
let active=!toon&&asset.clips.length>0,spin=false,yaw=-9,pitch=5,zoom=1,drag,player,frame=0,prev=0,time=0
for(const key of ['clip','play','seek','time'])get(key).hidden=!asset.clips.length
function request(){if(!frame&&!document.hidden)frame=requestAnimationFrame(paint)}
function paint(t){
  frame=0
  const elapsed=prev?Math.min(.09,(t-prev)/1000):0
  prev=t
  if(!player)return
  if(spin)yaw=(yaw+elapsed*30)%360
  const clip=select.value===''?-1:Number(select.value),d=asset.clips[clip]?.duration||0
  if(active&&d>0)time=(time+elapsed)%d
  slider.disabled=!d;slider.value=d?time/d:0
  get('time').value=time.toFixed(2)+' / '+d.toFixed(2)+' s'
  ctx.clearRect(0,0,canvas.width,canvas.height)
  const stats=player.draw(ctx,{clip,time,detail,clear:true,loop:false,camera:{yaw,pitch,distance:840/framing,zoom:zoom*framing*Math.min(canvas.width*.8,canvas.height*.82)/210}})
  if(toon)get('meta').textContent=stats.submitted.toLocaleString()+' 椭球   /   '+asset.clips.length+' CLIPS'
  if(active||spin)request()
}
function size(){
 const k=Math.min(devicePixelRatio||1,1400/canvas.clientWidth,1000/canvas.clientHeight)
 const width=Math.max(1,Math.round(canvas.clientWidth*k)),height=Math.max(1,Math.round(canvas.clientHeight*k))
 if(!player||width!==canvas.width||height!==canvas.height){
   player?.dispose();canvas.width=width;canvas.height=height
   player=Player(asset,{width,height});prev=0;request()
 }
}
function go(v){if(v&&Number(select.value)===-1)select.value='0';active=v;get('play').textContent=v?'暂停':'播放';prev=0;request()}
function turn(v){spin=v;get('orbit').textContent=v?'停止环绕':'环绕';prev=0;request()}
get('play').onclick=()=>go(!active)
select.onchange=()=>{time=0;go(Number(select.value)!==-1)}
slider.oninput=()=>{go(false);time=Number(slider.value)*asset.clips[Number(select.value)].duration}
get('orbit').onclick=()=>turn(!spin)
get('reset').onclick=()=>{yaw=-9;pitch=5;zoom=1;time=0;turn(false)}
canvas.onpointerdown=e=>{if(!e.isPrimary)return;turn(false);drag=[e.clientX,e.clientY,e.pointerId];canvas.setPointerCapture(e.pointerId)}
canvas.onpointermove=e=>{if(!drag||e.pointerId!==drag[2])return;yaw+=(e.clientX-drag[0])*.5;pitch=Math.max(-89,Math.min(89,pitch+(e.clientY-drag[1])*.45));drag=[e.clientX,e.clientY,e.pointerId];request()}
canvas.onlostpointercapture=()=>drag=null
canvas.onwheel=e=>{e.preventDefault();zoom=Math.min(3,Math.max(.5,zoom*Math.exp(-e.deltaY*.001)));request()}
canvas.onkeydown=e=>{if(e.code==='Space'){e.preventDefault();if(asset.clips.length)go(!active);else turn(!spin)}}
if(toon&&asset.look)for(const b of document.querySelectorAll('[data-look]'))if(b.dataset.look===asset.look)b.click()
new ResizeObserver(size).observe(canvas)
document.addEventListener('visibilitychange',()=>{prev=0;request()})
addEventListener('pagehide',()=>{cancelAnimationFrame(frame);frame=0;player?.dispose();player=null})
addEventListener('pageshow',size)
size()
</scr`+`ipt></html>`
}
