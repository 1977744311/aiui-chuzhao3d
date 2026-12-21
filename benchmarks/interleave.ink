<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import {createRenderer} from '../../canvas-boost.js'
import {createScene as scene0} from '../../baseline/engine.js'
import {createFlight as plane0} from '../../baseline/plane.js'
import {createScene as scene1} from '../../fixed/engine.js'
import {createFlight as plane1} from '../../fixed/plane.js'
import {createScene as scene2} from '../../lean/engine.js'
import {createFlight as plane2} from '../../lean/plane.js'
import {createScene as scene3} from '../../fast/engine.js'
import {createFlight as plane3} from '../../fast/plane.js'
const modes=['painter','contour','depth']
const name='inframe'
const indices=[0,1,2,3,1,3,0,2,3,2,1,0,2,0,3,1]
export default {
 onReady(){
  this.screen=wx.createCanvasContext('stage')
  this.models=[plane0(true),plane1(true),plane2(true),plane3(true)]
  this.scenes=[scene0,scene1,scene2,scene3].map(fn=>modes.map(visibility=>fn({visibility,backend:'wasm'})))
  this.screen.fillStyle='#40ff5e'
  this.screen.font='18px sans-serif'
  this.screen.fillText('同姿态轮流绘制 · 约 100 秒',94,165)
  this.screen.flush()
  console.info('CZ3D_TEST '+name+' READY')
  this.timer=setTimeout(()=>this.start(),6500)
 },
 start(){
  if(this.hidden||this.active)return
  this.active=true
  const rows=[]
  let block=-1,k=0,mode=0,combo=0,stamp=0,costs,options,counts
  const loop=this.loop=createRenderer({context:this.screen,width:480,height:352,doubleBuffer:true})
  loop.start((ctx,dt,time,id)=>{
   if(k%4===0){
    const section=Math.floor(time/4)
    if(section!==block){
     if(block>=0){
      const info=loop.getStats()
      if(section!==block+1||info.fallback||info.mode!=='buffered'||info.discarded||counts<1)throw Error('bad stage')
      rows.push([block,mode,counts,Math.round(1000*time)-stamp,...costs])
     }
     if(section===24){
      loop.destroy()
      this.active=false
      let i=0
      const send=()=>{
       if(i===rows.length){
        console.info('CZ3D_TEST '+name+' DONE '+rows.length)
        return
       }
       console.info('CZ3D_MEAS '+name+' '+JSON.stringify(rows[i++]))
       this.timer=setTimeout(send,28)
      }
      this.timer=setTimeout(send,400)
      return
     }
     block=section
     mode=Math.floor(block/2)%3
     counts=0;costs=[0,0,0,0];stamp=Math.round(time*1000)
    }
    options={time,yaw:60*(time-1),pitch:14,zoom:1.12,quality:'gloss'}
    combo=0
    counts++
   }
   const a=indices[k++%indices.length]
   const model=this.models[a],scene=this.scenes[a][mode]
   const start=performance.now()
   const s=model.draw(ctx,scene,options)
   costs[a]+=Math.round((performance.now()-start)*1000)
   if(s.fallback||s.backend!=='wasm'||s.visibility!==modes[mode]||s.submitted!==57||!s.drawn)throw Error('bad frame')
   if(!combo)combo=s.drawn
   if(combo!==s.drawn)throw Error('different culling')
  })
 },
 onShow(){this.hidden=false},
 onHide(){this.hidden=true;clearTimeout(this.timer);this.loop?.destroy()},
 onUnload(){
  this.onHide()
  for(const bank of this.scenes||[])for(const scene of bank)scene.dispose()
  this.models=this.screen=this.scenes=this.loop=null
 }
}
</script>
<page><view class="stage"><canvas class="stage" id="stage" width="480" height="352"/></view></page>
<style>.stage { width:100%; height:100%; background-color:#000; }</style>
