<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import { createScene, sampleAndReset } from '../../diag.js'
import { createFlight } from '../../models/diag.js'
import { createRenderer } from '../../canvas-boost.js'

export default {
  onReady() {
    this.screen=wx.createCanvasContext('stage')
    this.scenes=['depth','contour','painter','depth','contour','painter'].map((visibility,i)=>createScene({backend:i<3?'wasm':'js',visibility}))
    this.plane=createFlight(true)
    this.total=0
    this.live=true
    this.out=[]
    this.step()
  },
  step(){
    if(!this.live)return
    const i=this.total++
    if(i===60){
      console.info('CZ3D_DIAG DONE 60')
      return
    }
    const c=this.screen
    c.clearRect(0,0,480,352)
    const a=performance.now()
    const s=this.plane.draw(c,this.scenes[Math.floor(i/10)],{time:(i%10)/5,yaw:i*36,pitch:14,zoom:1.12,quality:'gloss'})
    const b=performance.now()
    c.flush()
    const f=performance.now()
    const row=sampleAndReset().map(v=>Math.round(v*100)/100)
    console.info('CZ3D_DIAG SAMPLE '+JSON.stringify([i,Math.round((b-a)*100)/100, Math.round((f-b)*100)/100,...row]))
    this.timer=setTimeout(()=>this.step(),42)
  },
  onHide(){this.live=false;clearTimeout(this.timer)},
  onUnload(){this.onHide()}
}
</script>
<page>
  <view class="stage">
    <canvas class="stage" id="stage" width="480" height="352"/>
  </view>
</page>
<style>
.stage { width:100%; height:100%; background-color:#000; }
</style>
