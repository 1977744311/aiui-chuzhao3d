export default {
  id: 'flight', title: 'Assemble, explode and orbit',
  build({view}) {
    const verify = (state,name) => [
      {wait: 1150},
      {expect: () => {
        const logs = (window.__inklab_engineLog || []).filter(e => e.text.includes('CZ3D_VIEW '))
        return logs.at(-1)?.text.includes('CZ3D_VIEW ' + state + ' wasm 57') || 'No matching frame for ' + name
      }},
      {shot: name}
    ]
    return [
      ...verify('0 -43','ready'),
      {activate: true}, ...verify('1 -43','exploded'),
      {press:'ArrowUp'}, ...verify('1 -8','front'),
      {activate: true}, ...verify('0 -8','assembled'),
      {press:'ArrowDown'}, ...verify('0 -43','restored'),
      {expect: () => view.isRunning() || 'Engine stopped'}
    ]
  }
}
