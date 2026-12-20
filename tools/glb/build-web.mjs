import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
process.chdir(import.meta.dirname)
const read=path=>readFileSync(path,'utf8')
const flags={absWorkingDir:import.meta.dirname,external:['node:fs','node:path'],bundle:true,minify:true,write:false,platform:'browser',target:'es2022',format:'iife',charset:'utf8',legalComments:'inline'}
const worker=await build({...flags,entryPoints:['web/worker.mjs'],plugins:[{
  name:'browser-io',setup(builder){
    builder.onResolve({filter:/^\.\.?\/platform\.mjs$/},()=>({path:resolve('web/platform.mjs')}))
  }
}]})
const viewer=await build({...flags,entryPoints:['web/app.mjs']})
const licenses=['../../LICENSE','../../THIRD_PARTY_NOTICES.txt',
 'node_modules/@gltf-transform/core/LICENSE.md','node_modules/@gltf-transform/extensions/LICENSE.md',
 'node_modules/property-graph/LICENSE','node_modules/ktx-parse/LICENSE','node_modules/meshoptimizer/LICENSE.md']
const text=licenses.map(path=>path.replace('node_modules/','').replace('../../','Chuzhao3D/')+'\n'+read(path)).join('\n\n')
const input=read('web/index.html')
const html=input.replace('/* STYLE */',()=>read('web/style.css'))
  .replace('>SAMPLE</script>',()=>'>'+readFileSync('samples/dive.glb').toString('base64')+'</script>')
  .replace('>FISH</script>',()=>'>'+readFileSync('samples/reef.glb').toString('base64')+'</script>')
  .replace('>RUNTIME</script>',()=> '>'+read('../../chuzhao3d.js')+'\n/*\n'+read('../../LICENSE')+'\n'+read('../../THIRD_PARTY_NOTICES.txt').replaceAll('*/','* /')+'\n*/\n</script>')
  .replace('>PLAYER</script>',()=> '>'+read('../../chuzhao-mesh.js')+'\n/*\n'+read('../../LICENSE')+'\n'+read('../../THIRD_PARTY_NOTICES.txt').replaceAll('*/','* /')+'\n*/\n</script>')
  .replace('>WORKER</script>',()=>'>'+worker.outputFiles[0].text+'</script>')
  .replace('>APP</script>',()=>'>'+viewer.outputFiles[0].text+'</script>')
  .replace('>NOTICES</script>',()=>'>'+text+'</script>')
if((html.match(/<\/script>/gi)||[]).length!==7 || /<script [^>]*src=/i.test(html))throw new Error('Check inline scripts')
writeFileSync('../../docs/convert.html',html)
console.log('Standalone HTML ·',Buffer.byteLength(html),'bytes')
