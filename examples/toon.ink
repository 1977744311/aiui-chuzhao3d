<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import {createToonPlayer,clearSceneCache} from '../../chuzhao3d.js'
import {createRenderer} from '../../canvas-boost.js'
import asset,{visibility} from '../../toon.js'

export default {
  onReady(){
    this.ctx=wx.createCanvasContext('stage')
    this.player=createToonPlayer(asset,{width:480,height:352,visibility})
    this.angle=0
    this.clip=this.player.clips.length?0:-1
    this.dirty=true
    this.loop=createRenderer({context:this.ctx,width:480,height:352,doubleBuffer:true})
    if(!this.hidden)this.start()
  },
  start(){
    if(this.started){this.loop.resume();return}
    this.started=true
    this.loop.start((ctx,dt,t)=>{
      if(this.dirty)this.since=t
      const {clip,angle,player}=this
      const stats=player.draw(ctx,{clip,clear:true,time:t-this.since,
        camera:{yaw:angle,pitch:6,distance:840,zoom:1.25}})
      ctx.fillStyle='#40ff5e';ctx.font='18px sans-serif'
      ctx.fillText((player.clips[clip]?.name||'静态')+'  ·  '+stats.submitted+' 件',16,27)
      ctx.fillText('轻点切换动作  ·  滑动旋转',16,336)
      if(this.dirty){
        console.info('CZ3D_TOON '+[clip,angle,stats.backend,stats.submitted,stats.drawn,player.clips.length+1].join(' '))
        this.dirty=false
      }
    })
  },
  next(){
    const count=this.player?.clips.length
    if(this.hidden||!count)return
    this.clip=(this.clip+1)%count
    this.dirty=true
    this.loop.requestImmediate()
  },
  onKeyUp(e){
    if(!['Enter','ArrowUp','ArrowDown'].includes(e.code))return
    e.preventDefault()
    if(e.repeat||this.hidden||!this.loop)return
    if(e.code==='Enter')return this.next()
    this.angle+=e.code==='ArrowUp'?45:-45
    this.dirty=true
    this.loop.requestImmediate()
  },
  onHide(){this.hidden=true;this.loop?.pause()},
  onShow(){this.hidden=false;if(this.loop)this.start()},
  onUnload(){
    this.loop?.destroy()
    this.player?.dispose()
    clearSceneCache()
    this.player=this.loop=this.ctx=null
  }
}
</script>
<page>
  <view class="stage" bindtap="next">
    <canvas class="stage" id="stage" width="480" height="352"/>
  </view>
</page>
<style>.stage { width:100%; height:100%; background-color:#000; }</style>
