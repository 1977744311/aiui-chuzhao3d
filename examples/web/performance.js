import {initLanguage, t} from './language.js'

const $=id=>document.getElementById(id), svg=$('plot')
const tabs=[...document.querySelectorAll('nav button')], data=measurements
const modes=['depth','contour','painter']
let names
if(!data.long)tabs[1].hidden=true
if(!data.trials)tabs[2].hidden=true
const colors=['#56e0c5','#ffb46a','#9dc4ff','#e0b5fd'], arms=['baseline','fixed','auto']
const sections=[['short','old-first','new-first','rested','draw'],['long','heap','cpu','transition'],
  ['planet','plane','contour','painter','cycle'],['memory','palette','rebuild']]
const fmt=n=>n.toFixed(2), signed=n=>Math.abs(n)<.005?'0.00':(n>0?'+':'')+fmt(n)
let tab=0, choice=0, cursor=0, chart, positions=[]
function table(columns,rows) {
  const head=document.querySelector('thead'), body=document.querySelector('tbody')
  head.replaceChildren();body.replaceChildren()
  function row(container,items,first) {
    const tr=container.insertRow()
    items.forEach((v,i)=>{
      const cell=document.createElement(first||!i?'th':'td')
      if(first||!i)cell.scope=first?'col':'row'
      cell.textContent=typeof v==='number'?fmt(v):v
      tr.append(cell)
    })
  }
  row(head,columns,true)
  rows.forEach(items=>row(body,items,false))
}
function choose(index,option,keepCursor=false) {
  names=t(['逐像素','轮廓采样','中心排序'],['Per pixel','Contour','Center sort'])
  const labels=t(['v0.6 高光','v0.7 高光','v0.7 自动'],['v0.6 gloss','v0.7 gloss','v0.7 auto'])
  tab=index
  choice=option
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)))
  const menu=t([['八轮','旧版先跑','新版先跑','空闲后'],['合成帧率','原生堆'],['星环','飞机 · 逐像素','飞机 · 轮廓','飞机 · 中心','四模型'],['换模型','高频换色']],
    [['8 runs','Old first','New first','After idle'],['FPS','Native heap'],['Rings','Plane · Pixel','Plane · Contour','Plane · Center','4 models'],['Models','Colors']])[tab]
  if(tab===0&&data.drawing)menu.push(t('同姿态', 'Same pose'))
  if(tab===1&&data.long.clocks.length)menu.push(t('CPU 与显示', 'CPU and display'))
  if(tab===1&&data.long.opening)menu.push(t('首分钟', 'First minute'))
  if(tab===3&&data.memory.release)menu.push(t('重建场景', 'Rebuilds'))
  if(choice>=menu.length)choice=0
  if(location.protocol==='https:'||location.protocol==='http:'){
    history.replaceState(null,'','#'+sections[tab][choice])
  }
  const controls=$('switches')
  if(controls.dataset.tab!==String(tab)){
    controls.dataset.tab=tab
    controls.replaceChildren(...menu.map((v,i)=>{
      const b=document.createElement('button')
      b.textContent=v;b.onclick=()=>choose(index,i)
      return b
    }))
  }
  ;[...controls.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===choice)))
  const method=$('method'), title=$('title')
  if(tab===0&&choice===4){
    title.textContent=t('1,000 组姿态 · 单次绘制耗时', '1,000 poses · Draw time')
    const keys=t(['v0.6','v0.7','实验 C','实验 D'],
      ['v0.6','v0.7','Test C','Test D'])
    const cols=modes.flatMap((m,i)=>['baseline','fixed','lean','fast'].map((k,j)=>{
      const value=data.drawing[m][k]
      return {value,color:j,text:names[i]+' · '+keys[j]+' · '+fmt(value)+' ms · '+data.drawing[m].groups+t(' 组', ' poses')}
    }))
    chart={cols,keys,groups:names,step:4,unit:'ms'}
    table(t(['方式','v0.6 ms','v0.7 ms','耗时变化'],
      ['Mode','v0.6 ms','v0.7 ms','Change']),modes.map((m,i)=>{
      const r=data.drawing[m]
      return [names[i],r.baseline,r.fixed,signed((r.fixed/r.baseline-1)*100)+'%']
    }))
    method.textContent=t('四份实现轮流绘制同一机位、同一姿态。柱越短，绘制调用越快。耗时不包含提交与显示等待。实验 C 调整投影尺寸计算，实验 D 调整材质查找。',
      'Four implementations take turns drawing the same pose and camera. Shorter bars mean faster draws. This excludes submission and display wait time. Test C changes projection sizing. Test D changes material lookup.')
  }else if(tab===0){
    title.textContent=t('云端邮差 · 57 个椭球', 'Cloud Post · 57 ellipsoids')
    const source=[data.paired,data.short,data.reverse,data.rested][choice]
    const packs=[source.v06,source.v07]
    if(choice===0){
      const order=['v06','v07','v07','v06','v07','v06','v06','v07']
      const runs=order.map((v,i)=>(i<4?data.short:data.reverse)[v].runs[i%4<2?0:1])
      const rows=runs.flatMap(r=>modes.map(mode=>({mode,...r[mode]})))
      chart=bars(rows,order.map(v=>'0.'+v.at(-1)),3)
    }else if(choice===3){
      chart=bars(packs.flatMap(x=>x.stages),['v0.6','v0.7'],9)
    }else{
      const a=choice===2?1:0, b=1-a, order=[a,b,b,a]
      const rows=order.flatMap((v,i)=>packs[v].stages[i<2?0:1])
      chart=bars(rows,order.map((v,i)=>'v0.'+(v+6)+(i<2?' ①':' ②')),9)
    }
    table(t(['遮挡方式','v0.6 FPS','v0.7 FPS','变化'],
      ['Mode','v0.6 FPS','v0.7 FPS','Change']),modes.map((m,i)=>{
      const [a,b]=packs.map(x=>(choice?x.overall:x)[m].fps)
      return [names[i],a,b,signed((b/a-1)*100)+'%']
    }))
    method.textContent=choice===0?t('每组 3 根柱代表同一轮的三种遮挡方式，每档合并 3 段。横轴按实测顺序标出版本。选择先跑的版本可以展开每一段。',
      'Each group shows three visibility modes from one run. Each bar pools three segments. The horizontal axis follows the actual test order. Select the starting version to inspect each segment.'):choice===3?t('每次测试前至少 3 分钟没有运行本项目的测试页。先测新版，再测旧版。每版 9 段，每档 3 段。单次小幅差异不能代表持续提升。',
      'Each version ran for nine segments, three per mode, after at least three minutes without the test page running. The new version ran first. A small gap in one run may not persist.'):t('同一套页面，每次重新安装和打开。表格按版本合并本组的两轮，保留所有慢帧。新版先跑组的第一轮也用于空闲后对照。',
      'We reinstalled and opened the same page each time. The table pools two runs per build and includes slow frames. The first new-build run in the new-first group also appears in the idle comparison.')
  }else if(tab===1){
    const r=data.long
    title.textContent=choice?t('每分钟采样一次', 'One sample per minute'):t('每分钟切换遮挡方式', 'Visibility changes every minute')
    if(choice===3) {
      title.textContent=t('中心排序 · 掉帧前后', 'Center sort · Before and after the FPS drop')
      const r0=r.opening
      const samples=r0.points
      const cols=samples.map(([at,fps,mhz,temp])=>({value:fps,label:Math.round(at)+'s',
        text:fmt(at)+t(' 秒起 · ', ' s · ')+fmt(fps)+' FPS · CPU '+mhz+' MHz'+(temp==null?'':' · '+temp+' ℃')}))
      chart={unit:'FPS',cols,keys:[t('约每秒一次的实际合成帧率', 'Compositor FPS, sampled about once a second')],series:[cols.map(x=>x.value)]}
      table(t(['观察窗口','FPS','CPU MHz','峰值 ℃'],
      ['Window','FPS','CPU MHz','Peak °C']),[r0.before,r0.after].map(x=>[
        Math.round(x.start)+'–'+Math.round(x.end)+t(' 秒', ' s'),x.fps,Math.round(x.mhz).toString(),x.peakC==null?'—':String(x.peakC)]))
      method.textContent=t('第 17 秒附近出现掉帧，期间没有切换遮挡模式。观察到转折后，各取约 10 秒对照。CPU 均频没有同步下降。点按曲线可查看该秒的温度和频率。',
      'FPS dropped around second 17 with the same visibility mode throughout. We selected two windows of about ten seconds around the observed drop. Average CPU frequency did not fall with FPS. Tap the line to inspect temperature and frequency.')
    }else if(choice===2) {
      title.textContent=t('CPU 均频与显示读数', 'Average CPU frequency and display readings')
      const cols=r.clocks.map((s,i)=>({value:s.mhz,color:modes.indexOf(r.minutes[i].mode),
        text:minute(i+1)+' · '+names[modes.indexOf(r.minutes[i].mode)]+' · '+fmt(r.minutes[i].fps)+' FPS · '+s.mhz+' MHz'}))
      chart={unit:'MHz',cols,keys:names,groups:cols.map((_,i)=>String(i+1)),step:1}
      const cell=n=>n==null?'—':String(n)
      table(t(['分钟','FPS','P95 ms','CPU MHz','峰值 ℃'],
      ['Min','FPS','P95 ms','CPU MHz','Peak °C']),r.clocks.map((s,i)=>[String(i+1),r.minutes[i].fps,r.minutes[i].p95,cell(s.mhz),cell(s.peakC)]))
      method.textContent=t('CPU 均频来自整分钟的频率驻留计数。温度取该分钟可读 CPU 测点中的最高采样值。九次系统快照的 VSYNC 周期均为 16.67 ms，未读到系统渲染目标。图中帧率取自实际显示事件。',
      'CPU frequency uses time spent at each frequency over a minute. Temperature is the highest readable CPU sensor sample in that minute. Nine system snapshots showed a 16.67 ms VSYNC interval with no reported render target. FPS uses actual display events.')
    }else if(choice) {
      chart=lines([r.heap],[t('v0.7 原生堆', 'v0.7 native heap')],i=>i+t(' 分钟', ' min'))
      table(t(['单位 MiB','开始','峰值','结束'],
      ['MiB','Start','Peak','End']),[[t('原生堆', 'Native heap'),r.heap[0],Math.max(...r.heap),r.heap.at(-1)]])
      method.textContent=t('运行中保持一个渲染器、三个场景。开始时和每次切换时采样，最后一次取自第 9 分钟结束时。',
      'One renderer and three scenes stayed active. We sampled at startup, at each mode change and at the end of minute nine.')
    } else {
      chart=bars(r.minutes,r.minutes.map((_,i)=>String(i+1)),1)
      table(t(['FPS','前 3 分钟','后 6 分钟','全程'],
      ['FPS','First 3 min','Last 6 min','All']),modes.map((m,i)=>[names[i],r.first[m].fps,r.later[m].fps,r.overall[m].fps]))
      method.textContent=t('横轴为第 1 到第 9 分钟。整段含切换的记录中，帧间隔达到 100 ms 的次数为 ',
      'Minutes 1–9, including mode changes. Intervals of at least 100 ms occurred ')+r.whole.stalls+t('，最长 ', ' times. The longest was ')+fmt(r.whole.peak)+t(' ms。',' ms.')
    }
  }else if(tab===2){
    title.textContent=t(['星环观测站 · 逐像素','云端邮差 · 逐像素','云端邮差 · 轮廓采样','云端邮差 · 中心排序','切换模型 · 轮廓采样'],
      ['Ring Station · Per pixel','Cloud Post · Per pixel','Cloud Post · Contour','Cloud Post · Center sort','Model changes · Contour'])[choice]
    const result=data.trials[['planet','plane','contour','painter','cycle'][choice]]
    const cols=[0,1,2].flatMap(i=>arms.map((key,j)=>({value:result[key].runs[i],color:j,
      text:round(i+1)+' · '+labels[j]+' · '+fmt(result[key].runs[i])+' FPS'})))
    chart={keys:labels,cols,groups:[1,2,3].map(round),step:3,unit:'FPS'}
    table(t(['画质','FPS','P95 ms','简化 / 帧'],
      ['Shading','FPS','P95 ms','Simplified / frame']),arms.map((key,i)=>[labels[i],result[key].fps,result[key].p95,result[key].simplified]))
    method.textContent=t('每轮都运行三种设置，轮流先测。图中每柱合并该轮同设置的 3 段。目标 ',
      'All three settings run in each round with a rotating start. Each bar combines three segments with the same setting. Target ')+[25,25,40,60,40][choice]+t(' FPS。简化件数按整段实际绘制次数取均值，包含双缓冲队列末帧。', ' FPS. The mean number of simplified parts uses all draws including the final queued frame.')
  }else{
    title.textContent=t(['四个模型轮换 · 18 段','648 种配色 · 23 个槽位','同一架飞机 · 18 次重建'],
      ['Four models · 18 segments','648 colors · 23 slots','One plane · 18 rebuilds'])[choice]
    const series=[[data.memory.v06,data.memory.v07],[data.memory.palette],[data.memory.release]][choice]
    const keys=t([['v0.6 换模型','v0.7 换模型'],['v0.7 高频换色'],['v0.7 重建场景']],
      [['v0.6 models','v0.7 models'],['v0.7 colors'],['v0.7 rebuilds']])[choice]
    chart=lines(series.map(s=>s.mib),keys,i=>i===0?t('开始', 'Start'):i===19?t('静置', 'Idle'):segment(i))
    table(t(['单位 MiB','第 3 段','峰值','静置','增量'],
      ['MiB','Seg. 3','Peak','Idle','Delta']),series.map((s,i)=>[choice?'v0.7':i?'v0.7':'v0.6',s.mib[3],s.peak,s.mib[19],signed(s.warmGrowth)]))
    method.textContent=t('每段提交 36 帧，结束后另静置 4 秒。增量从第 3 段算起。', '36 submissions per segment and four seconds idle at the end. Delta is measured from segment 3. ')+
      (choice===2?t('保留同一个模型和渲染器，每段结束后释放场景，下次切换时再创建。', 'We reuse the model and renderer, dispose of the scene after each segment and rebuild it for the next one.'):choice===1?t('每段替换 36 种颜色，累计回收 ', '36 colors change per segment, with ')+series[0].cache.evicted+t(' 次。', ' total evictions.'):t('不同测试起点有差异，建议比较各自预热后的走势。', 'Starting levels differ. Compare the trend after warm-up for each run.'))
  }
  $('legend').replaceChildren(...chart.keys.map((k,i)=>{
    const span=document.createElement('span');span.style.setProperty('--key',colors[i]);span.textContent=k;return span
  }))
  if(!keepCursor)cursor=chart.cols.length-1
  draw()
}
const minute=i=>t('第 '+i+' 分钟','Minute '+i)
const round=i=>t('第 '+i+' 轮','Round '+i)
const segment=i=>t('第 '+i+' 段','Segment '+i)
function bars(rows,groups,step){
  return {keys:names,groups,step,unit:'FPS',cols:rows.map((r,i)=>{
    const color=modes.indexOf(r.mode)
    const label=step===3?round(Math.floor(i/3)+1)+' · v'+groups[Math.floor(i/3)]
      :step===9?groups[Math.floor(i/9)]+' · '+segment(i%9+1):minute(i+1)
    return {value:r.fps,color,text:label+' · '+names[color]+' · '+fmt(r.fps)+' FPS · P95 '+fmt(r.p95)+' ms'}
  })}
}
function lines(series,keys,label){
  return {keys,series,unit:'MiB',cols:series[0].map((_,i)=>({label:label(i),value:Math.max(...series.map(v=>v[i])),
    text:label(i)+' · '+keys.map((key,j)=>key+' '+fmt(series[j][i])+' MiB').join(' · ')}))}
}
function show(i){
  cursor=Math.max(0,Math.min(chart.cols.length-1,i))
  const text=chart.cols[cursor].text
  $('readout').textContent=text
  svg.setAttribute('aria-valuenow',cursor+1);svg.setAttribute('aria-valuetext',text)
  $('marker').setAttribute('transform','translate('+positions[cursor]+' 0)')
}
function draw(){
  const w=svg.clientWidth,h=svg.clientHeight
  if(!w||!chart)return
  const left=chart.unit==='MHz'?43:33,right=w-9,top=35,bottom=h-31,span=right-left
  const {cols,keys,series,groups,step,unit}=chart
  const n=cols.length
  const low=series&&unit==='MiB'?Math.max(0,Math.floor(Math.min(...series.flat())/5)*5-5):0
  const stride=series?Math.max(2,Math.ceil((Math.max(...cols.map(c=>c.value))-low)/4)):Math.ceil(Math.max(...cols.map(c=>c.value))/20)*5
  const y=v=>bottom-(v-low)*(bottom-top)/(4*stride)
  const line=(a,b,c,d,col,attrs='')=>'<line x1="'+a+'" y1="'+b+'" x2="'+c+'" y2="'+d+'" stroke="'+col+'" '+attrs+'/>'
  const text=(x,t,l,anchor='middle')=>'<text x="'+x+'" y="'+t+'" text-anchor="'+anchor+'">'+l+'</text>'
  let result=text(0,16,unit,'start')
  for(let i=0;i<=4;i++){
    const v=low+stride*i, at=y(v)
    result+=line(left,at,right,at,'#335165')+text(left-8,at+4,v,'end')
  }
  positions=[]
  if(series){
    cols.forEach((r,i)=>{
      const x=left+span*i/(n-1)
      positions.push(x)
      if(i===0||i===n-1||i%(n===10?3:n>30?15:6)===0&&i<n-2)
        result+=text(x,bottom+21,r.label,i===0?'start':i===n-1?'end':'middle')
    })
    series.forEach((v,j)=>{
      result+='<polyline points="'+v.map((p,i)=>positions[i]+','+y(p)).join(' ')+'" fill="none" stroke="'+colors[j]+'" stroke-width="2.5"/>'
      v.forEach((p,i)=>{result+='<circle cx="'+positions[i]+'" cy="'+y(p)+'" r="'+(n>30?2.2:3.4)+'" fill="'+colors[j]+'"/>'})
    })
  }else{
    const block=span/groups.length
    groups.forEach((l,j)=>{
      const start=left+block*j
      if(j)result+=line(start,top,start,bottom,'#627b8a','stroke-dasharray="3 4"')
      result+=text(start+block/2,bottom+21,l)
    })
    const size=block*.92/step, width=Math.min(size*.78,64)
    cols.forEach((r,i)=>{
      const x=left+Math.floor(i/step)*block+block*.04+(i%step+.5)*size
      const at=y(r.value)
      positions.push(x)
      result+='<rect x="'+(x-width/2)+'" y="'+at+'" width="'+width+'" height="'+(bottom-at)+'" rx="'+Math.min(3,width/3)+'" fill="'+colors[r.color]+'"/>'
      if(size>42)result+=text(x,at-8,unit==='MHz'?Math.round(r.value):fmt(r.value))
    })
  }
  result+='<g id="marker"><path d="M-5 5H5L0 12Z" fill="#fff"/>'+line(0,15,0,bottom,'#e3f2fb','opacity=".7" stroke-dasharray="3 3"')+'</g>'
  svg.setAttribute('aria-valuemax',n)
  svg.innerHTML=result
  show(cursor)
}
function locate(e){
  const x=e.clientX-svg.getBoundingClientRect().left
  show(positions.reduce((best,p,i)=>Math.abs(x-p)<Math.abs(x-positions[best])?i:best,0))
}
svg.onpointerdown=locate
svg.onpointermove=e=>{if(e.pointerType==='mouse'||e.buttons)locate(e)}
svg.onkeydown=e=>{
  const n=chart.cols.length
  const key={ArrowLeft:cursor-1,ArrowRight:cursor+1,Home:0,End:n-1}[e.key]
  if(typeof key==='number'){e.preventDefault();show(key)}
}
tabs.forEach((b,i)=>b.onclick=()=>choose(i,0))
new ResizeObserver(draw).observe(svg)
function openSection(){
  const key=location.hash.slice(1)
  const i=sections.findIndex((items,index)=>!tabs[index].hidden&&items.includes(key))
  if(i<0)choose(0,0)
  else choose(i,sections[i].indexOf(key))
}
initLanguage(()=>{
  delete $('switches').dataset.tab
  choose(tab,choice,true)
})
window.addEventListener('hashchange',openSection)
openSection()
