export default {
  id:'poses', title:'Eight poses across two math backends and two submission paths',
  build() {
    const steps = [{wait:1550}]
    for (let i=0; i<32; i++) {
      if (i) steps.push({activate:true},{wait:620})
      steps.push({expect:() => (window.__inklab_engineLog || []).some(e => e.text.includes('CZ3D_POSE '+i+' ')) || 'Missing pose '+i})
      steps.push({shot:'pose-'+i})
    }
    return steps
  }
}
