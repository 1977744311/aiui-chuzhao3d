<script def>{"navigationBarTitleText":"出招 3D"}</script>
<script setup>
import wx from 'wx'
import { createScene } from '../../chuzhao3d.js'
import { createFlight } from '../../models/flight.js'
import { createRenderer } from '../../canvas-boost.js'
import { poses, modes } from '../../poses.js'

export default {
  onReady() {
    this.screen = wx.createCanvasContext('stage')
    this.index = 0
    this.models = [createFlight(),createFlight(true)]
    this.scenes = {wasm:createScene({ backend:'wasm' }), js:createScene({backend:'js'})}
    if (!this.hidden) this.display()
  },
  display() {
    this.loop?.destroy()
    this.ready = false
    const i = this.index
    const pose = poses[Math.floor(i/modes.length)]
    const mode = modes[i%modes.length]
    const model = this.models[Number(pose.mono)]
    const scene = this.scenes[mode.backend]
    let stats
    const loop = this.loop = createRenderer({ context:this.screen, width:480, height:352,
      doubleBuffer:mode.buffered,
      onSubmit: (now,id) => {
        if (id !== 3) return
        const path = loop.getStats()
        loop.pause()
        if (path.fallback || path.mode !== (mode.buffered ? 'buffered' : 'direct') ||
          stats.backend !== mode.backend || stats.quality !== pose.quality || stats.visibility !== 'depth' || stats.submitted !== 57 || stats.drawn < 6) {
          console.error('CZ3D_FAILED ' + i)
          return
        }
        this.ready = true
        console.info('CZ3D_POSE ' + [i,stats.backend,path.mode,stats.submitted].join(' '))
      }
    })
    loop.start(ctx => { stats = model.draw(ctx,scene,pose) })
  },
  onKeyUp(event) {
    if (event.code !== 'Enter') return
    event.preventDefault()
    if (this.ready && !event.repeat && !this.hidden) {
      this.index = (this.index+1) % (poses.length*modes.length)
      this.display()
    }
  },
  onShow() { this.hidden = false; if (this.screen) this.display() },
  onHide() { this.hidden = true; this.loop?.destroy() },
  onUnload() { this.onHide(); this.screen = this.models = this.scenes = this.loop = null }
}
</script>
<page><canvas id="stage" class="stage" width="480" height="352"/></page>
<style>.stage { width:100%; height:100%; background-color:#000; }</style>
