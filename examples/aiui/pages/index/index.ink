<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import { createScene, createSpring, clearSceneCache } from '../../chuzhao3d.js'
import { createFlight } from '../../models/flight.js'
import { createRenderer } from '../../canvas-boost.js'

function text(c, x, y, label, right = false) {
  c.font = '20px sans-serif'
  c.textAlign = right ? 'right' : 'left'
  c.fillStyle = '#40ff5e'
  c.fillText(label, x, y)
}

export default {
  onReady() {
    this.screen = wx.createCanvasContext('stage')
    this.scene = createScene({ width:480, height:352 })
    this.plane = createFlight(true)
    this.spread = createSpring()
    this.angle = createSpring(-43)
    this.yaw = -43
    this.open = false
    this.changed = true
    if (!this.hidden) this.start()
  },
  start() {
    const loop = this.loop = createRenderer({ context:this.screen, width:480, height:352 })
    loop.start((ctx, dt, time) => {
      const spread = this.spread.step(this.open ? 1 : 0,dt)
      const yaw = this.angle.step(this.yaw,dt) + 7*Math.sin(time*.78)
      const f = this.plane.draw(ctx,this.scene,{ time,yaw,zoom:1.12,spread,quality:'gloss' })
      text(ctx,22,35,'云端邮差')
      text(ctx,458,35,(f.backend === 'wasm' ? 'Wasm' : 'JS') + ' · ' + f.submitted + ' 件',true)
      text(ctx,22,328,'滑动旋转')
      text(ctx,458,328,this.open ? '轻点组装' : '轻点拆解',true)
      if (this.changed) {
        console.info('CZ3D_VIEW ' + [this.open ? 1 : 0, this.yaw, f.backend, f.submitted].join(' '))
        this.changed = false
      }
    })
    loop.requestImmediate()
  },
  toggle() {
    if (!this.loop || this.hidden) return
    this.open = !this.open
    this.changed = true
    this.loop.requestImmediate()
  },
  onKeyUp(event) {
    const code = event.code
    if (!['Enter','ArrowUp','ArrowDown'].includes(code)) return
    event.preventDefault()
    if (!this.loop || this.hidden || event.repeat) return
    if (code === 'Enter') return this.toggle()
    this.yaw += code === 'ArrowUp' ? 35 : -35
    this.changed = true
    this.loop.requestImmediate()
  },
  onShow() {
    this.hidden = false
    if (this.loop) this.loop.resume()
    else if (this.screen) this.start()
  },
  onHide() { this.hidden = true; this.loop?.pause() },
  onUnload() {
    this.loop?.destroy()
    this.scene?.dispose()
    clearSceneCache()
    this.loop = this.plane = this.scene = this.screen = null
  }
}
</script>
<page>
  <view class="stage" bindtap="toggle">
    <canvas class="stage" id="stage" width="480" height="352"/>
  </view>
</page>
<style>
.stage { width:100%; height:100%; background-color:#000; }
</style>
