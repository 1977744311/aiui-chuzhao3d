import assert from 'node:assert/strict'

// Records calls and their parameters at the moment of use, including nested
// state changes. Does not implement projection, ordering, or any rasterization.
export function recorder() {
  const log = [], stack = []
  let state = { fillStyle: '#123', strokeStyle:'#234', globalAlpha:.3, matrix:[1,0,0,1,30,40] }
  const api = {
    log, stack, state: () => structuredClone(state),
    save() { stack.push({...state}) },
    restore() { assert.ok(stack.length); state = stack.pop() },
    setTransform(...m) { state.matrix = m; record('matrix',m) },
    createRadialGradient(...a) {
      const stops = []
      return { stops, addColorStop(offset,c) { stops.push([offset,c]) }, params:a }
    },
    fill() { log.push(['fill',state.fillStyle?.stops ?? state.fillStyle,state.globalAlpha]) },
    stroke() { log.push(['stroke',state.strokeStyle,state.globalAlpha,state.lineWidth]) }
  }
  function record(name,values) {
    assert.ok(values.every(Number.isFinite), name+' must be finite')
    log.push([name,...values])
  }
  for (const op of ['beginPath','moveTo','lineTo','arc','ellipse','quadraticCurveTo','closePath','fillRect','rect','clip']) {
    api[op] = (...a) => record(op,a)
  }
  for (const key of ['lineWidth','strokeStyle','fillStyle','lineJoin','lineCap','globalAlpha']) {
    Object.defineProperty(api,key,{ get:() => state[key], set:value => { state[key] = value } })
  }
  return api
}
export function close(a,b,path = '') {
  if (typeof a === 'number') {
    assert.ok(Math.abs(a-b) <= 1e-8, path+' '+a+' vs '+b)
  } else if (Array.isArray(a)) {
    assert.equal(a.length,b.length,path)
    for (let i=0;i<a.length;i++) close(a[i],b[i],path+'['+i+']')
  } else assert.deepEqual(a,b,path)
}
