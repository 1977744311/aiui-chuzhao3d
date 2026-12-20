<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import {createScene,createAssembly,clearSceneCache} from '../../chuzhao3d.js'
import {createRenderer} from '../../canvas-boost.js'
import {asset,camera} from '../../asset.js'

const modes=['contour','depth','painter']
const names=['均衡','精确','极速']
export default {
  onReady(){
    this.screen=wx.createCanvasContext('stage')
    this.model=createAssembly(asset)
    this.capacity=asset.groups.reduce((n,g)=>n+g.parts.length,0)>144?1024:144
    this.view=0
    this.yaw=-54
    this.scenes={}
    if(!this.hidden)this.start()
  },
  start(){
    if(this.loop){this.loop.resume();return}
    this.dirty=true
    const loop=this.loop=createRenderer({context:this.screen,width:480,height:352})
    loop.start((ctx,dt,time)=>{
      const mode=modes[this.view]
      if(!this.scenes[mode])this.scenes[mode]=createScene({visibility:mode,capacity:this.capacity})
      const stats=this.model.draw(ctx,this.scenes[mode],{...camera,yaw:this.yaw+5*Math.sin(time),pitch:16},time)
      ctx.setTransform(1,0,0,1,0,0)
      ctx.fillStyle='#40ff5e';ctx.font='18px sans-serif';ctx.textAlign='left'
      ctx.fillText(names[this.view]+'   '+stats.backend+'   '+stats.submitted+' 件',18,28)
      ctx.fillText('轻点切换遮挡  ·  滑动旋转',18,334)
      if(this.dirty){
        console.info('CZ3D_MODEL '+[mode,this.yaw,stats.backend,stats.submitted,stats.drawn].join(' '))
        this.dirty=false
      }
    })
  },
  toggle(){
    if(!this.loop||this.hidden)return
    this.view=(this.view+1)%modes.length
    this.dirty=true
    this.loop.requestImmediate()
  },
  onKeyUp(event){
    if(!['Enter','ArrowUp','ArrowDown'].includes(event.code))return
    event.preventDefault()
    if(event.repeat||this.hidden||!this.loop)return
    if(event.code==='Enter')return this.toggle()
    this.yaw+=event.code==='ArrowUp'?45:-45
    this.dirty=true
    this.loop.requestImmediate()
  },
  onShow(){this.hidden=false;if(this.screen)this.start()},
  onHide(){this.hidden=true;this.loop?.pause()},
  onUnload(){
    this.onHide()
    this.loop?.destroy()
    this.loop=null
    for(const key of modes)this.scenes?.[key]?.dispose()
    clearSceneCache()
    this.screen=this.model=this.scenes=null
  }
}
</script>
<page>
  <view class="stage" bindtap="toggle">
    <canvas class="stage" id="stage" width="480" height="352"/>
  </view>
</page>
<style>.stage { width:100%; height:100%; background-color:#000; }</style>
