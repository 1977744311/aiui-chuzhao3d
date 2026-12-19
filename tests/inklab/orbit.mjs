const pair = ['painter','depth']
export default {
  id:'orbit', title:'Balanced visibility comparison',
  build() {
    const seen = tag => (window.__inklab_engineLog || []).some(e=>e.text.includes('CZ3D_PERF '+tag))
    const expect = tag => ({expect:async () => {
      const start=Date.now()
      while (!seen(tag)) {
        if (seen('ABORT') || Date.now()-start>11000) return 'Missing '+tag
        await new Promise(resolve=>setTimeout(resolve,100))
      }
      return true
    }})
    const steps = [expect('READY ABBABAAB'),{activate:true},expect('BEGIN ABBABAAB')]
    for (const [i,letter] of Array.from('ABBABAAB').entries()) {
      const mode=letter==='A'?pair[0]:pair[1]
      steps.push(expect('START '+i+' '+mode),{wait:2350},{shot:mode+'-'+i},
        {expect:()=>!seen('END '+i+' ') || 'Late screenshot '+i},expect('END '+i+' '))
    }
    steps.push(expect('DONE ABBABAAB'))
    return steps
  }
}
