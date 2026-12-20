export default {
  id:'assembly',title:'A named assembly, three visibility modes and input',
  build({view}){
    const state=(expected,name)=>[
      {wait:1200},
      {expect:()=>{
        const row=(window.__inklab_engineLog||[]).filter(r=>r.text.includes('CZ3D_MODEL ')).at(-1)
        const text=row?.text.split('CZ3D_MODEL ')[1]||''
        const [mode,yaw,backend,parts,drawn]=text.split(' ')
        return (mode+' '+yaw===expected && backend==='__BACKEND__' && Number(parts)===__COUNT__ && Number(drawn)>0)||'Expected '+expected+' got '+text
      }},
      {shot:name}
    ]
    return [
      ...state('contour -54','ready'),
      {activate:true},...state('depth -54','depth'),
      {press:'ArrowUp'},...state('depth -9','turn'),
      {activate:true},...state('painter -9','fast'),
      {press:'ArrowDown'},...state('painter -54','return'),
      {activate:true},...state('contour -54','restored'),
      {expect:()=>view.isRunning()||'Stopped'}
    ]
  }
}
