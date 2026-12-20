// Generate the four-page device project in a fresh directory. It contains
// a stock SDK for performance and screenshots and a separate diagnostic copy.
// There is no ADB, installation or device interaction in this script.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..',import.meta.url))
const target = resolve(process.argv[2] || 'dist/suite')
if (existsSync(target)) throw new Error('Choose a fresh output directory')

// Instrument the same call sites as the recorded run. Refuse to silently
// measure a different section after an SDK rebuild changes the bundle.
function instrument(source) {
  function patch(before,after) {
    if (source.split(before).length!==2) throw new Error('Check timing marker: '+before)
    source = source.replace(before,after)
  }
  patch('    const v = makeView(camera2, screen);\n    const flat =','    const prof0 = ts(); const v = makeView(camera2, screen);\n    const flat =')
  patch('if (!depth.block) depth.clear();','if(!depth.block){const pre=ts();depth.clear();timings[0]+=ts()-pre;}')
  // A native submit includes clear on the first block. Count that once in scan.
  patch('batch = function(first, order, n, parts, f, near, keep = 0) {',
    'batch = function(first, order, n, parts, f, near, keep = 0) {const batchStart=ts();')
  patch('return first + done;', 'timings[3]+=ts()-batchStart;return first+done;')
  patch('spans = block.select(j);','spans = block.select(j);if(spans>0)timings[6]++;')
  patch('    const b = f.data;\n    let reordered;','    timings[1]+=ts()-prof0; const b = f.data;\n    let reordered;')
  patch('    if (depth || !flat) this.ex.prepare(this.size, depth ? 1 : 0, flat ? 0 : 1, v.width, v.height);',
    '    if (depth || !flat) {const dt=ts();this.ex.prepare(this.size,depth?1:0,flat?0:1,v.width,v.height);timings[2]+=ts()-dt}')
  patch('          const pad = 1.5 +','          let mid=ts();const pad = 1.5 +')
  patch('spans = depth.raster(...coeff,', 'const stop=ts();timings[2]+=stop-mid;mid=stop;spans = depth.raster(...coeff,')
  patch('if (spans < -1)', 'timings[3]+=ts()-mid;if(spans>0)timings[6]++;if (spans < -1)')
  patch('if (spans > 0) depth.clip(ctx, spans, b, at, part.material);',
    'const aa=ts();if(spans>0)depth.clip(ctx,spans,b,at,part.material);const bb=ts();timings[4]+=bb-aa;')
  patch('          drawn++;','          timings[5]+=ts()-bb;drawn++;')
  patch('ctx.rect(l, y, r - l, rows);','timings[7]++;ctx.rect(l,y,r-l,rows);')
  patch('ctx.rect(c & 511,','timings[7]++;ctx.rect(c & 511,')
  patch('let a = runs[j++];','timings[7]++;let a = runs[j++];')
  patch('while ((a = runs[j++]) >= 0) ctx.lineTo((a & 65535) * 0.25, (a >>> 16) * 0.25);',
    'while((a=runs[j++])>=0){timings[7]++;ctx.lineTo((a&65535)*.25,(a>>>16)*.25)}')
  patch('const code = runs[j], y =','timings[7]++; const code = runs[j], y =')
  return `const timings = [0,0,0,0,0,0,0,0,0,0]
const ts=()=>performance.now()
export function sampleAndReset(){
 const q=timings.slice();timings.fill(0);return q
}
` + source
}

const tmp = mkdtempSync(join(tmpdir(),'chuzhao3d-suite-'))
try {
  for (const name of ['flight','poses','orbit']) {
    execFileSync(process.execPath,[join(root,'scripts/demo.mjs'),name,join(tmp,name),'contour'])
  }
  const work = join(tmp,'flight')
  // Device project only. InkLab scenarios remain in the individual projects.
  rmSync(join(work,'e2e'),{recursive:true})
  for (const name of ['poses','orbit','profile']) {
    const from = name==='profile' ? join(root,'benchmarks/profile.ink') : join(tmp,name,'pages/index/index.ink')
    cpSync(from,join(work,'pages',name,'index.ink'))
  }
  cpSync(join(tmp,'poses/poses.js'),join(work,'poses.js'))
  const flight = readFileSync(join(work,'models/flight.js'),'utf8')
  writeFileSync(join(work,'models/diag.js'),flight.replace('../chuzhao3d.js','../diag.js'))
  const sdk = readFileSync(join(work,'chuzhao3d.js'),'utf8')
  writeFileSync(join(work,'diag.js'),instrument(sdk))
  const app = JSON.parse(readFileSync(join(work,'app.json'),'utf8'))
  app.pages = ['pages/orbit/index','pages/profile/index','pages/poses/index','pages/index/index']
  writeFileSync(join(work,'app.json'),JSON.stringify(app,null,2)+'\n')
  mkdirSync(dirname(target),{recursive:true})
  mkdirSync(target)
  cpSync(work,target,{recursive:true,errorOnExist:true,force:false})
  console.log(target)
} finally {
  rmSync(tmp,{recursive:true,force:true})
}
