// Keep only the 60 numeric diagnostic rows from the most recent complete
// run. Logs and device identifiers never appear in the JSON output.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const modes = ['depth','contour','painter']
const columns = ['draw','flush','clear','setup','project','scan','clip','paint','masks','pathOps']

export function summarize(rows) {
  assert.equal(rows.length,60,'Expected 6 groups of 10 samples')
  for (const [i,row] of rows.entries()) {
    assert.ok(Array.isArray(row) && row.length===13 && row[0]===i,'Bad diagnostic sample '+i)
    assert.ok(row.every(x=>Number.isFinite(x)&&x>=0))
    assert.equal(row[11]+row[12],0,'Unexpected diagnostic columns')
  }
  return Array.from({length:6},(_,index)=>{
    const data = rows.slice(index*10+1,index*10+10)
    const result = {backend:index<3?'wasm':'js',visibility:modes[index%3]}
    for (const [i,key] of columns.entries()) {
      const mean = data.reduce((sum,row)=>sum+row[i+1],0)/data.length
      result[key] = Number(mean.toFixed(2))
    }
    return result
  })
}

function extract(lines) {
  let rows = [], done = false
  for (const line of lines.split('\n')) {
    if (line.includes('CZ3D_DIAG DONE 60')) done=true
    const data = line.split('CZ3D_DIAG SAMPLE ')[1]
    if (!data) continue
    const row = JSON.parse(data)
    if (row[0]===0) rows=[]
    rows.push(row)
    done=false
  }
  assert.ok(done,'Last diagnostic run incomplete')
  summarize(rows)
  return rows
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2]
  if (file==='--extract') console.log(JSON.stringify(extract(readFileSync(0,'utf8'))))
  else if (file) console.table(summarize(JSON.parse(readFileSync(file,'utf8'))))
  else throw new Error('Pass a JSON file or pipe a complete run into --extract')
}
