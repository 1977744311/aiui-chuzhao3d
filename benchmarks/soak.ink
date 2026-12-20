<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import {createScene} from '../../chuzhao3d.js'
import {createFlight} from '../../models/flight.js'
import {createRenderer} from '../../canvas-boost.js'

const modes=['painter','contour','depth']
export default {
  onReady(){
    this.screen=wx.createCanvasContext('stage')
    this.plane=createFlight(true)
    this.step=0
    this.screen.fillStyle='#40ff5e'
    this.screen.font='20px sans-serif'
    this.screen.fillText('场景释放测试 · 轻点开始',84,170)
    this.screen.flush()
    console.info('CZ3D_SOAK READY')
  },
  advance(){
    if(this.loop||!this.screen||this.hidden||this.step>=18)return
    const i=this.step++,visibility=modes[i%3]
    this.scene=createScene({visibility,backend:'wasm'})
    const loop=this.loop=createRenderer({
      context:this.screen,width:480,height:352,doubleBuffer:true,
      onSubmit:(_,id)=>{
        if(id!==36)return
        const stats=loop.getStats()
        this.release()
        if(stats.mode!=='buffered'||stats.discarded||stats.fallback)console.error('CZ3D_SOAK FAILED')
        else console.info('CZ3D_SOAK RELEASED '+i+' '+visibility+' '+id)
      }
    })
    loop.start((ctx,dt,t,id)=>{
      const s=this.plane.draw(ctx,this.scene,{time:t,yaw:id*10,pitch:14,zoom:1.12,quality:'gloss'})
      if(s.backend!=='wasm'||s.fallback||s.submitted!==57||!s.drawn)throw new Error('Unexpected draw path')
    })
  },
  release(){
    this.loop?.destroy()
    this.scene?.dispose()
    this.loop=this.scene=null
  },
  onKeyUp(e){
    if(e.code==='Enter'){e.preventDefault();if(!e.repeat)this.advance()}
  },
  onShow(){this.hidden=false},
  onHide(){this.hidden=true;this.release()},
  onUnload(){this.onHide();this.screen=this.plane=null}
}
</script>
<page><view class="stage" bindtap="advance"><canvas class="stage" id="stage" width="480" height="352"/></view></page>
<style>.stage { width:100%; height:100%; background-color:#000; }</style>
