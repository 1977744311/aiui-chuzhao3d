<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import {createScene} from '../../chuzhao3d.js'
import {createFlight} from '../../models/flight.js'
import {createRenderer} from '../../canvas-boost.js'
const order='ABCBCACAB'
const labels=['painter','contour','depth']
const period=60
const tag='CZ3D_HOLD '
export default {
  onReady(){
    this.ctx=wx.createCanvasContext('stage')
    this.subject=createFlight(true)
    this.scenes={A:createScene({visibility:'painter',backend:'wasm'}),B:createScene({visibility:'contour',backend:'wasm'}),C:createScene({visibility:'depth',backend:'wasm'})}
    this.label('三档连续运行 9 分钟 · 轻点开始')
    console.info(tag+'READY')
  },
  label(m){
    const c=this.ctx
    c.setTransform(1,0,0,1,0,0)
    c.clearRect(0,0,480,352)
    c.font='20px sans-serif'
    c.textAlign='center'
    c.fillStyle='#40ff5e'
    c.fillText(m,240,180)
    c.flush()
  },
  start(){
    if(!this.ctx||this.used||this.hidden)return
    this.used=true;this.running=true
    this.phase=-1;this.submitted=0;this.prev=-1
    console.info(tag+'BEGIN')
    this.timer=setTimeout(()=>this.run(),4000)
  },
  run(){
    if(!this.running)return
    const loop=this.loop=createRenderer({context:this.ctx,width:480,height:352,doubleBuffer:true,
      onSubmit:(at,id)=>{
        if(id!==++this.submitted)this.fail('sequence')
      }})
    const start=performance.now()
    loop.start((ctx,dt,t,id)=>{
      const stage=Math.floor(t/period)
      if(stage!==this.phase){
        const stats=loop.getStats()
        if(stage!==this.phase+1||stats.mode!=='buffered'||stats.fallback||stats.scheduler!=='raf'||stats.discarded||id!==this.submitted+(id===1?1:2)){
          this.fail('invalid');return
        }
        const data=[stage,this.submitted,Math.round(t*1000),Math.round(performance.now()-start)]
        if(stage===order.length){
          this.running=false
          loop.destroy()
          console.info(tag+'DONE '+JSON.stringify(data))
          this.timer=setTimeout(()=>this.label('连续运行已完成'),800)
          return
        }
        this.phase=stage
        this.scene=this.scenes[order[stage]]
        console.info(tag+'STEP '+JSON.stringify([...data,this.scene.visibility]))
      }
      const s=this.subject.draw(ctx,this.scene,{time:t,yaw:60*(t-1),pitch:14,zoom:1.12,quality:'gloss'})
      if(s.visibility!==labels['ABC'.indexOf(order[stage])]||s.quality!=='gloss'||s.backend!=='wasm'||s.fallback||s.submitted!==57||s.drawn<6)this.fail('frame')
    })
  },
  fail(why){
    if(!this.running)return
    this.running=false
    clearTimeout(this.timer)
    this.loop?.destroy()
    console.error(tag+'ABORT '+why)
  },
  onKeyUp(e){
    if(e.code==='Enter'){e.preventDefault();if(!e.repeat)this.start()}
  },
  onShow(){this.hidden=false},
  onHide(){this.hidden=true;this.fail('hidden')},
  onUnload(){
    this.onHide();clearTimeout(this.timer)
    for(const k of ['A','B','C'])this.scenes[k].dispose()
    this.ctx=this.subject=this.scene=this.scenes=this.loop=null
  }
}
</script>
<page>
  <view class="stage" bindtap="start">
    <canvas class="stage" id="stage" width="480" height="352"/>
  </view>
</page>
<style>
.stage {width:100%;height:100%;background-color:#000;}
</style>
