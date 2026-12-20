// Run with --expose-gc in a new process. Keep one conversion alive at a time.
import {convert} from './convert.mjs'
import {setImmediate as next} from 'node:timers/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const path=process.argv[2]||'samples/dive.glb'
const loops=Number(process.argv[3]||12)
assert.ok(globalThis.gc&&Number.isInteger(loops)&&loops>=3,'node --expose-gc memory.mjs <file.glb> 12')
async function once(){
  const result=await convert(path,{parts:80})
  const checksum=createHash('sha256').update(result.js).digest('hex')
  for(const c of [result.comparison,result.validation]){c.width=1;c.height=1}
  return checksum
}
const samples=[]
async function sample(j) {
  for(let i=0;i<3;i++){await next();globalThis.gc()}
  const {heapUsed,rss,external,arrayBuffers}=process.memoryUsage()
  console.error(j,heapUsed,external,arrayBuffers,rss)
  if(rss>512*1024*1024)throw new Error('Desktop regression check reached 512 MiB RSS')
  samples.push({round:j,heapUsed,rss,external,arrayBuffers})
}
const checksum=await once()
await sample(0)
for(let i=1;i<=loops;i++){
  assert.equal(await once(),checksum,'Non-deterministic output')
  await sample(i)
}
const delta=Object.fromEntries(['heapUsed','rss','external','arrayBuffers'].map(k=>[k,samples.at(-1)[k]-samples[0][k]]))
console.log(JSON.stringify({node:process.version,arch:process.arch,loops,checksum,delta,samples},null,2))
