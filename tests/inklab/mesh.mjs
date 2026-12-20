export default {
  id:'mesh',title:'Textured mesh, skeletal clips and camera rotation',
  build({view}){
    const count=__CLIPS__,first=count?0:-1
    const state=(clip,yaw,name)=>[
      {wait:1400},
      {expect:()=>{
        const row=(window.__inklab_engineLog||[]).filter(r=>r.text.includes('CZ3D_MESH ')).at(-1)
        const text=row?.text.split('CZ3D_MESH ')[1]||''
        const [c,a,backend,parts,drawn,size]=text.split(' ')
        return (Number(c)===clip&&Number(a)===yaw&&backend==='wasm'&&Number(parts)===__COUNT__&&
          Number(drawn)>0&&Number(size)>0)||'Unexpected player state '+text
      }},
      {shot:name}
    ]
    const plan=state(first,0,'ready')
    if(count>1)plan.push({activate:true},...state(1,0,'second'))
    plan.push({press:'ArrowUp'},...state(count>1?1:first,45,'turn'))
    if(count>2)plan.push({activate:true},...state(2,45,'third'))
    const end=count>2?2:count>1?1:first
    plan.push({press:'ArrowDown'},...state(end,0,'return'))
    if(count>1)plan.push({activate:true},...state((end+1)%count,0,'next'))
    plan.push({expect:()=>view.isRunning()||'Stopped'})
    return plan
  }
}
