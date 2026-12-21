// Build the four-way drawing-cost diagnostic. All patches apply in fresh
// temporary copies of src/. Nothing is installed or opened on a device.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('..',import.meta.url))
const [baseline,dir] = process.argv.slice(2)
if (!baseline || !dir) throw Error('Pass the v0.6.0 SDK and a new output directory')
const out = resolve(dir)
const data = join(root,'docs/data/v07')
const meta = JSON.parse(readFileSync(join(data,'rg1-draw.json'),'utf8'))
const checked = (bytes,expected) => {
  if (createHash('sha256').update(bytes).digest('hex')!==expected) throw Error('Diagnostic build differs from recording')
  return bytes
}
const app = join(root,'examples/aiui')
const page = checked(readFileSync(join(root,'benchmarks/interleave.ink')),meta.pageSha256)
const model = readFileSync(join(app,'models/flight.js'),'utf8').replace('../chuzhao3d.js','./engine.js')
const bundles = {
  baseline:checked(readFileSync(baseline),meta.engines.baseline),
  fixed:checked(readFileSync(join(root,'chuzhao3d.js')),meta.engines.fixed)
}
for (const name of ['lean','fast']) {
  const tmp = mkdtempSync(join(tmpdir(),'chuzhao3d-bench-'))
  try {
    cpSync(join(root,'src'),join(tmp,'src'),{recursive:true})
    execFileSync('git',['apply','--unidiff-zero',join(data,name+'.patch')],{cwd:tmp})
    const result = await build({absWorkingDir:tmp,entryPoints:['src/index.js'],bundle:true,
      write:false,format:'esm',platform:'neutral',target:'es2020',charset:'utf8'})
    bundles[name] = checked(result.outputFiles[0].contents,meta.engines[name])
  } finally {
    rmSync(tmp,{recursive:true,force:true})
  }
}
mkdirSync(dirname(out),{recursive:true})
mkdirSync(out)
for (const name of ['app.js','app.json','AGENTS.md','canvas-boost.js','canvas-boost.LICENSE','LICENSE','THIRD_PARTY_NOTICES.txt'])
  cpSync(join(app,name),join(out,name))
for (const [key,bytes] of Object.entries(bundles)) {
  mkdirSync(join(out,key))
  writeFileSync(join(out,key,'engine.js'),bytes)
  writeFileSync(join(out,key,'plane.js'),model)
}
mkdirSync(join(out,'pages/index'),{recursive:true})
writeFileSync(join(out,'pages/index/index.ink'),page)
console.log(out)
