import {validateBytes} from 'gltf-validator'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const [directory]=process.argv.slice(2)
const data=JSON.parse(readFileSync(join(directory,'browser.json')))
for(const row of data.rows){
  const b=readFileSync(join(directory,row.id+'.glb'))
  const {issues,validatorVersion}=await validateBytes(b,{maxIssues:100000,writeTimestamp:false})
  const json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
  assert.equal((json.animations||[]).length,row.clips)
  assert.equal(json.nodes.filter(n=>n.mesh!==undefined).length,row.parts)
  Object.assign(row,{errors:issues.numErrors,warnings:issues.numWarnings})
  data.validatorVersion=validatorVersion
  assert.equal(row.errors+row.warnings,0,row.id)
}
writeFileSync(join(directory,'verified.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
console.log('PASS',data.rows.length,'downloaded GLBs')
