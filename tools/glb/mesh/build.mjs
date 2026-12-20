import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
process.chdir(resolve(import.meta.dirname,'../../..'))
mkdirSync('dist',{recursive:true})
const root='tools/glb/mesh/',src=root+'raster.ts'
execFileSync(process.execPath,['node_modules/assemblyscript/bin/asc.js',src,'-O3','--runtime','stub',
  '--noAssert','--use','abort=','--initialMemory','1','-o','dist/mesh.wasm'],{stdio:'inherit'})
const bytes=readFileSync('dist/mesh.wasm')
if(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length)throw Error('Unexpected Wasm imports')
const digest=createHash('sha256').update(readFileSync(src)).digest('hex')
writeFileSync(root+'wasm.mjs','// Generated from raster.ts · sha256='+digest+'\nexport default "'+
  bytes.toString('base64').replace(/=+$/,'')+'"\n')
await build({entryPoints:[root+'player.mjs'],outfile:'chuzhao-mesh.js',bundle:true,format:'esm',platform:'neutral',
 target:'es2020',charset:'utf8',banner:{js:'// AIUI Chuzhao3D · optional mesh player · MIT · see LICENSE and THIRD_PARTY_NOTICES.txt'}})
copyFileSync('chuzhao-mesh.js','skills/aiui-chuzhao3d/assets/chuzhao-mesh.js')
console.log('Optional mesh player ·',readFileSync('chuzhao-mesh.js').length,'bytes · kernel',bytes.length)
