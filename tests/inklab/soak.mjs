export default {
  id:'soak',title:'Repeated creation and release of three scenes',
  build() {
    const expect=tag=>({expect:async()=>{
      const start=Date.now()
      while(!(window.__inklab_engineLog||[]).some(e=>e.text.includes('CZ3D_SOAK '+tag))){
        if(Date.now()-start>14000)return 'Missing '+tag
        await new Promise(r=>setTimeout(r,120))
      }
      return true
    }})
    const plan=[expect('READY')]
    for(let i=0;i<18;i++){
      plan.push({activate:true},expect('RELEASED '+i+' '+['painter','contour','depth'][i%3]+' 36'))
      if(i===2||i===17)plan.push({shot:'cycle-'+(i+1)/3})
    }
    return plan
  }
}
