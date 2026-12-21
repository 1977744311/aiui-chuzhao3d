import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {preferredLanguage} from '../examples/web/language.js'
import {demoArguments} from '../scripts/demo-language.mjs'
import {steps, names, notes} from '../tools/glb/web/messages.mjs'

test('language preference is URL, explicit choice, browser, then English',()=>{
  assert.equal(preferredLanguage('zh','en','en-US'),'zh-CN')
  assert.equal(preferredLanguage('en-US','zh-CN','zh'),'en')
  assert.equal(preferredLanguage('invalid','zh-CN','en-GB'),'zh-CN')
  assert.equal(preferredLanguage(null,null,'zh-Hans-CN'),'zh-CN')
  assert.equal(preferredLanguage(null,null,'zh-TW'),'zh-CN')
  assert.equal(preferredLanguage('zho','x','fr-FR'),'en')
  assert.equal(preferredLanguage(),'en')
})

test('all progress, look and warning codes have a Simplified Chinese and English label',()=>{
  for(const [code,pair] of Object.entries({...steps,...names,...notes})){
    assert.equal(pair.length,2,code)
    assert.match(pair[0],/\p{Script=Han}/u,code)
    assert.match(pair[1],/[a-z]/i,code)
    assert.doesNotMatch(pair[1],/\p{Script=Han}/u,code)
  }
})

test('AIUI demo language is resolved before generating an app',()=>{
  assert.deepEqual(demoArguments(['file','--lang=en','--half']),{args:['file','--half'],language:'en'})
  assert.throws(()=>demoArguments(['--lang=fr']),/--lang/)
  assert.throws(()=>demoArguments(['--lang=zh','--lang=en']),/--lang/)
  const dir=mkdtempSync(join(tmpdir(),'chuzhao-languages-'))
  const page='pages/index/index.ink'
  const generate=(name,...options)=>{
    const path=join(dir,name)
    execFileSync(process.execPath,['scripts/demo.mjs','flight',path,...options])
    return file=>readFileSync(join(path,file),'utf8')
  }
  try{
    const base=generate('base')
    const en=generate('en','--lang=en')
    const zh=generate('zh','--lang=zh-CN')
    for(const file of [page,'AGENTS.md','app.json','models/flight.js','chuzhao3d.js']){
      assert.equal(base(file),readFileSync(join('examples/aiui',file),'utf8'))
      assert.equal(base(file),zh(file))
      if(file.endsWith('.js'))assert.equal(base(file),en(file))
      else assert.doesNotMatch(en(file),/\p{Script=Han}/u)
    }
    assert.match(en(page),/Cloud Post/)
    assert.match(en('AGENTS.md'),/Chuzhao3D/)
    assert.equal(JSON.parse(en('app.json')).agentName,'Chuzhao3D')
  }finally{rmSync(dir,{recursive:true,force:true})}
})
