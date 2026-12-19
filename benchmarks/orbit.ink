<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import { createScene } from '../../chuzhao3d.js'
import { createFlight } from '../../models/flight.js'
import { createRenderer } from '../../canvas-boost.js'

const plan = 'ABBABAAB'
const pair = ['painter','depth']
const now = () => performance.now()
export default {
  onReady() {
    this.ctx = wx.createCanvasContext('stage')
    this.aircraft = createFlight(true)
    this.scenes = {
      A: createScene({visibility:pair[0],backend:'wasm'}),
      B: createScene({visibility:pair[1],backend:'wasm'})
    }
    if (!this.hidden) this.idle()
  },
  label(text) {
    const c = this.ctx
    c.setTransform(1,0,0,1,0,0)
    c.clearRect(0,0,480,352)
    c.font = '22px sans-serif'
    c.textAlign = 'center'
    c.fillStyle = '#40ff5e'
    c.fillText(text,240,180)
    c.flush()
  },
  idle() {
    this.label('环绕对照 · 轻点开始 · 约 75 秒')
    console.info('CZ3D_PERF READY ' + plan)
  },
  start() {
    if (!this.ctx || this.running || this.hidden) return
    this.running = true
    this.label('即将开始 · 请保持前台')
    console.info('CZ3D_PERF BEGIN ' + plan)
    this.timer = setTimeout(() => this.stage(0),4000)
  },
  stage(index) {
    if (!this.running) return
    if (index === plan.length) {
      this.running = false
      console.info('CZ3D_PERF DONE ' + plan)
      this.label('已完成 8 段 · 轻点重测')
      return
    }
    const key = plan[index], scene = this.scenes[key]
    const times = []
    let invalid = false
    const loop = this.loop = createRenderer({
      context:this.ctx, width:480, height:352, doubleBuffer:true,
      onSubmit: (at,id) => {
        times.push(Math.round((at-t0)*1000))
        if (at-t0<8000) return
        const stats = loop.getStats()
        loop.destroy()
        if (invalid || stats.fallback || stats.mode!=='buffered' || stats.scheduler!=='raf' ||
            stats.discarded || times.length!==id) return this.abort('invalid-path')
        console.info('CZ3D_PERF END '+index+' '+times.length)
        let offset = 0
        const next = now()+205
        const send = () => {
          if (!this.running) return
          const chunk = times.slice(offset,offset+115)
          console.info('CZ3D_PERF TIMES '+JSON.stringify([index,offset,chunk]))
          offset += chunk.length
          if (offset<times.length) this.timer = setTimeout(send,28)
          else this.timer = setTimeout(()=>this.stage(index+1),Math.max(25,next-now()))
        }
        this.timer = setTimeout(send,28)
      }
    })
    const t0 = now()
    console.info('CZ3D_PERF START '+index+' '+scene.visibility)
    loop.start((ctx,dt,time) => {
      const s = this.aircraft.draw(ctx,scene,{time,yaw:60*(time-1),pitch:14,zoom:1.12,quality:'gloss'})
      if (s.backend!=='wasm' || s.visibility!==scene.visibility || s.quality!=='gloss' ||
          s.fallback || s.submitted!==57 || s.drawn<6) invalid = true
    })
  },
  abort(reason) {
    this.running = false
    clearTimeout(this.timer)
    this.loop?.destroy()
    console.info('CZ3D_PERF ABORT '+reason)
    if (!this.hidden) this.label('本轮无效 · 轻点重试')
  },
  onKeyUp(e) {
    if (e.code==='Enter') {
      e.preventDefault()
      if (!e.repeat) this.start()
    }
  },
  onShow() { this.hidden = false; if (this.ctx && !this.running) this.idle() },
  onHide() { this.hidden = true; if (this.running) this.abort('hidden') },
  onUnload() {
    this.onHide()
    this.loop = this.ctx = this.scenes = this.aircraft = null
  }
}
</script>
<page>
  <view class="stage" bindtap="start">
    <canvas class="stage" id="stage" width="480" height="352"/>
  </view>
</page>
<style>
.stage { width:100%; height:100%; background-color:#000; }
</style>
