<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import { createRenderer } from '../../canvas-boost.js'
// MODEL_IMPORTS
const settings = {}
const {visibility,targetFPS,counts} = settings
const order = 'ABCBCACAB'
const labels = ['baseline','fixed','auto']
export default {
  onReady() {
    this.screen = wx.createCanvasContext('stage')
    this.subjects = []
    this.scenes = []
    if (!this.hidden) this.idle()
  },
  label(text) {
    const c = this.screen
    c.setTransform(1,0,0,1,0,0)
    c.clearRect(0,0,480,352)
    c.font='22px sans-serif'
    c.fillStyle='#40ff5e'
    c.textAlign='center'
    c.fillText(text,240,180)
    c.flush()
  },
  idle() {
    this.label('版本对照 · 轻点开始 · 约 85 秒')
    console.info('CZ3D_PERF READY '+order)
  },
  start() {
    if (!this.screen || this.running || this.hidden) return
    this.running=true
    this.label('即将开始 · 请保持前台')
    console.info('CZ3D_PERF BEGIN '+order)
    this.timer=setTimeout(()=>this.stage(0),4000)
  },
  stage(i) {
    if (!this.running) return
    if (i===order.length) {
      this.running=false
      console.info('CZ3D_PERF DONE '+order)
      this.label('已完成 9 段 · 轻点重测')
      return
    }
    const k=('ABC'.indexOf(order[i])+settings.offset)%3, scene=this.scenes[k], figures=this.subjects[k]
    const quality=k===2?'auto':'gloss'
    const times=[], levels=[0,0,0]
    let simplified=0, invalid=false
    const loop=this.loop=createRenderer({context:this.screen,width:480,height:352,doubleBuffer:true,
      onSubmit:(at,id)=>{
        times.push(Math.round((at-t0)*1000))
        if (at-t0<8000) return
        const stats=loop.getStats()
        loop.destroy()
        if (invalid || stats.fallback || stats.mode!=='buffered' || stats.scheduler!=='raf' ||
            stats.discarded || times.length!==id) return this.abort('invalid-path')
        console.info('CZ3D_PERF END '+i+' '+times.length)
        console.info('CZ3D_TRIAL '+JSON.stringify({stage:i,arm:labels[k],visibility,targetFPS,
          levels,simplified,cache:k?scene.getMaterialCacheStats():null}))
        let offset=0
        const next=performance.now()+205
        const send=()=>{
          if (!this.running) return
          const chunk=times.slice(offset,offset+115)
          console.info('CZ3D_PERF TIMES '+JSON.stringify([i,offset,chunk]))
          offset+=chunk.length
          if (offset<times.length) this.timer=setTimeout(send,28)
          else this.timer=setTimeout(()=>this.stage(i+1),Math.max(25,next-performance.now()))
        }
        this.timer=setTimeout(send,28)
      }
    })
    const t0=performance.now()
    console.info('CZ3D_PERF START '+i+' '+labels[k])
    loop.start((ctx,dt,time)=>{
      const f=Math.min(figures.length-1,Math.floor(time/2))
      const s=figures[f].draw(ctx,scene,{time,yaw:60*(time-1),pitch:14,zoom:1.12,quality})
      if (s.visibility!==visibility || s.quality!==quality || s.fallback || s.backend!=='wasm' ||
          s.submitted!==counts[f] || s.drawn<1) invalid=true
      if (s.auto) {
        levels[s.auto.level==='full'?0:s.auto.level==='balanced'?1:2]++
        simplified+=s.auto.simplified
      } else levels[0]++
    })
  },
  abort(reason) {
    this.running=false
    clearTimeout(this.timer)
    this.loop?.destroy()
    console.info('CZ3D_PERF ABORT '+reason)
  },
  onKeyUp(e) {
    if (e.code==='Enter') { e.preventDefault(); if(!e.repeat)this.start() }
  },
  onShow() { this.hidden=false; if(this.screen&&!this.running)this.idle() },
  onHide() { this.hidden=true; if(this.running)this.abort('hidden') },
  onUnload() {
    this.onHide()
    for(const s of this.scenes||[])s.dispose()
    this.scenes=this.screen=this.subjects=this.loop=null
  }
}
</script>
<page><view class="stage" bindtap="start"><canvas class="stage" id="stage" width="480" height="352"/></view></page>
<style>.stage { width:100%; height:100%; background-color:#000; }</style>
