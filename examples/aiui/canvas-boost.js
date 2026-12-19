// AIUI Canvas Boost · MIT · Copyright (c) 2026 Steven
// https://github.com/1977744311/aiui-canvas-boost
// One renderer owns one mounted 2D context. Draw a complete, synchronous frame.
// wx stays in the page. Ink can bind timer functions outside globalThis.
function platform() {
  return {
    now: () => performance.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: id => clearTimeout(id),
    requestAnimationFrame: typeof requestAnimationFrame === 'function'
      ? fn => requestAnimationFrame(fn) : null,
    cancelAnimationFrame: typeof cancelAnimationFrame === 'function'
      ? id => cancelAnimationFrame(id) : null,
    createCanvas: (w, h) => typeof Canvas === 'function' ? new Canvas(w, h) : null
  }
}

function slot(host, width, height) {
  const canvas = host.createCanvas(width, height)
  if (!canvas) throw new Error('Canvas unavailable')
  let ctx
  try { ctx = canvas.getContext('2d', { desynchronized: true }) }
  catch { /* Some Ink versions accept one argument. */ }
  if (!ctx) ctx = canvas.getContext('2d')
  if (!ctx || typeof ctx.flush !== 'function') throw new Error('Offscreen flush unavailable')
  return { canvas, ctx, id: 0 }
}

function clean(ctx, w, h) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, w, h)
  ctx.beginPath()
}

/**
 * @param {object} options
 * @param {object} options.context Page context from wx.createCanvasContext(id)
 * @param {number} options.width Canvas width in pixels
 * @param {number} options.height Canvas height in pixels
 * @param {boolean} [options.doubleBuffer=true] Rotate two script-owned canvases
 * @param {number} [options.fps] Optional maximum rate. Omit to follow the display.
 * @param {Function} [options.onSubmit] (nowMs, frameId) after the page flush returns
 * @param {object} [options.host] Optional clock, scheduling and Canvas adapter
 */
export function createRenderer(options = {}) {
  let { context: screen, width, height, doubleBuffer = true, fps, onSubmit, host = platform() } = options
  if (!screen || typeof screen.flush !== 'function') throw new TypeError('Use a mounted 2D context with flush()')
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0)) throw new RangeError('Invalid canvas dimensions')
  if (fps !== undefined && (!Number.isFinite(fps) || fps < 1 || fps > 240)) throw new RangeError('Expected 1–240 FPS')
  if (typeof doubleBuffer !== 'boolean') throw new TypeError('doubleBuffer must be boolean')
  if (onSubmit != null && typeof onSubmit !== 'function') throw new TypeError('Invalid onSubmit')
  const period = fps === undefined ? 0 : 1000 / fps
  const tolerance = Math.min(1, period * 0.08)
  let synced = typeof host.requestAnimationFrame === 'function' && typeof host.cancelAnimationFrame === 'function'
  let state = 'idle', generation = 0, draw = null, raf = null, job = null
  let buffers = null, queued = null, index = 0, urgent = false, fallback = null
  let lastDraw = null, elapsed = 0, due = null, lastSubmit = null, sampleStart = null
  let drawn = 0, submitted = 0, discarded = 0, sampleCount = 0, submitFps = 0

  function discard() {
    if (queued) discarded++
    queued = null
  }

  function disable(reason) {
    discard()
    buffers = null
    fallback = reason
  }

  function allocate() {
    if (!doubleBuffer || buffers || fallback) return
    try {
      if (!screen.createPattern && !screen.drawImage) return disable('no-blit')
      const a = slot(host, width, height), b = slot(host, width, height)
      if (a.ctx === b.ctx || a.ctx === screen || b.ctx === screen) return disable('shared-context')
      buffers = [a, b]
    } catch { disable('no-offscreen') }
  }

  function cancel() {
    generation++
    if (raf !== null) {
      if (synced) host.cancelAnimationFrame(raf)
      else host.clearTimeout(raf)
    }
    if (job !== null) host.clearTimeout(job)
    raf = job = null
    discard()
    urgent = false
    due = lastDraw = lastSubmit = sampleStart = null
    sampleCount = submitFps = 0
  }

  function pause() {
    if (state !== 'running') return
    state = 'paused'
    cancel()
  }

  function destroy() {
    if (state === 'destroyed') return
    state = 'destroyed'
    cancel()
    buffers = draw = onSubmit = screen = host = null
  }

  function count(id) {
    const now = host.now()
    if (sampleStart === null) sampleStart = now
    else sampleCount++
    const span = now - sampleStart
    if (span >= 1000) {
      submitFps = 1000 * sampleCount / span
      sampleCount = 0
      sampleStart = now
    }
    submitted++
    lastSubmit = now
    if (onSubmit) onSubmit(now, id)
  }

  // Snapshot as late as possible, after recording the next frame.
  function present(prev) {
    let pattern
    if (typeof screen.createPattern === 'function') {
      try { pattern = screen.createPattern(prev.canvas, 'no-repeat') } catch { /* drawImage below */ }
    }
    screen.save()
    try {
      clean(screen, width, height)
      if (pattern) {
        screen.fillStyle = pattern
        screen.fillRect(0, 0, width, height)
      } else screen.drawImage(prev.canvas, 0, 0)
    } finally { screen.restore() }
    screen.flush()
  }

  function paint(ticket) {
    const now = host.now()
    const dt = lastDraw === null ? 0 : Math.max(0, (now - lastDraw) / 1000)
    lastDraw = now
    elapsed += dt
    const direct = urgent || !buffers
    urgent = false
    if (direct) discard()
    const target = direct ? null : buffers[index]
    const ctx = direct ? screen : target.ctx
    const id = ++drawn
    ctx.save()
    try {
      clean(ctx, width, height)
      const result = draw(ctx, dt, elapsed, id)
      if (result && typeof result.then === 'function') throw new TypeError('Draw synchronously')
    } finally { ctx.restore() }
    if (ticket !== generation) { discarded++; return }
    if (direct) {
      screen.flush()
      count(id)
      return
    }
    const prev = queued
    if (prev) {
      try { present(prev) }
      catch {
        // Never replay user logic to recover a failed canvas.
        disable('blit-failed')
        discarded++
        return
      }
    }
    target.id = id
    queued = target
    index ^= 1
    if (prev) count(prev.id)
  }

  function schedule(ticket) {
    if (synced) {
      try {
        raf = host.requestAnimationFrame(() => tick(ticket))
        return
      } catch { synced = false }
    }
    raf = host.setTimeout(() => tick(ticket), 16)
  }

  function run(ticket) {
    if (ticket !== generation) return
    job = null
    try { paint(ticket) }
    catch (error) { pause(); throw error }
  }

  function tick(ticket) {
    if (ticket !== generation) return
    raf = null
    // Queue at most one task. A busy device never accumulates catch-up draws.
    schedule(ticket)
    if (job !== null) return
    const now = host.now()
    if (period && !urgent) {
      if (due !== null && now + tolerance < due) return
      if (due === null || now - due >= period) due = now
      due += period
    }
    if (urgent || !buffers) return run(ticket)
    if (queued) {
      try { queued.ctx.flush() }
      catch { disable('flush-failed'); return run(ticket) }
    }
    try { job = host.setTimeout(() => run(ticket), 0) }
    catch { disable('post-failed'); run(ticket) }
  }

  function resume() {
    if (state !== 'paused') return
    allocate()
    state = 'running'
    schedule(generation)
  }

  function start(callback) {
    if (state !== 'idle') throw new Error('Call start once; use resume after pause')
    if (typeof callback !== 'function') throw new TypeError('Expected a draw function')
    draw = callback
    state = 'paused'
    resume()
  }

  function requestImmediate() {
    if (state === 'running') urgent = true
  }

  function getStats() {
    return {
      state, mode: buffers ? 'buffered' : 'direct', fallback,
      scheduler: synced ? 'raf' : 'timer', drawn, submitted, discarded,
      pending: queued ? 1 : 0, submitFps, lastSubmitMs: lastSubmit
    }
  }

  return { start, pause, resume, requestImmediate, getStats, destroy }
}
