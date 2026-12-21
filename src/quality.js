// This is a drawing budget, not a clock. The application owns scheduling,
// input and presentation. A slow callback alone can mean an idle/30 Hz host.
export function clock() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now() : Date.now()
}

const WINDOW = 1500
const RECOVER = 8000
const BOUNCE = 10000
const BACKOFF = 60000

export function qualityBudget(targetFPS) {
  const budget = 1000/targetFPS
  const pause = Math.max(1000,4*budget)
  let level, previous, previousCost, upgraded, blockedUntil, spare
  let count, elapsed, intervals, work

  function clearWindow() {
    count = elapsed = intervals = work = 0
  }
  function reset() {
    level = spare = 0
    upgraded = blockedUntil = -Infinity
    previous = null
    clearWindow()
  }
  reset()

  // Only successfully completed draws are samples. Pair their costs with
  // the corresponding start-to-start gap, not the following frame's cost.
  function finish(start, end) {
    const gap = start-previous
    if (!Number.isFinite(start) || !Number.isFinite(end) || end<start) {
      reset()
      return
    }
    if (previous !== null && (gap<0 || gap>pause)) reset()
    if (previous !== null && gap>0) {
      count++
      elapsed += gap
      // A single long preemption should not spoil an entire window.
      intervals += Math.min(gap,3*budget)
      work += Math.min(previousCost,3*budget)
    }
    previous = start
    previousCost = end-start
    if (elapsed < WINDOW || count < 4) return
    const interval = intervals/count
    const cost = work/count
    const late = interval > budget*1.04
    if (late && cost >= budget*.45) {
      if (start-upgraded < BOUNCE) blockedUntil = start+BACKOFF
      level = Math.min(2,level+1)
      spare = 0
    } else if (level && start>=blockedUntil && cost<budget*(late ? .30 : .65)) {
      // Timers can stay slow even after load disappears. Recover only with
      // substantial spare drawing time, and step up one level at a time.
      spare += elapsed
      if (spare >= RECOVER) {
        level--
        upgraded = start
        spare = 0
      }
    } else spare = 0
    clearWindow()
  }
  return { reset, finish, levelAt(start) {
    if (previous !== null && (start<previous || start-previous>pause)) reset()
    return level
  } }
}
