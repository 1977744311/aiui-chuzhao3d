import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'

const page = new URL('../examples/playground.html',import.meta.url)
const server = createServer((request,response) => {
  const route=request.url.split('?')[0]
  if(request.method==='GET'&&/^\/data\/grains\/[a-zA-Z0-9_]+-[a-f0-9]{12}\.bin$/.test(route)){
    try{
      const bytes=readFileSync(new URL('../docs'+route,import.meta.url))
      response.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}).end(bytes)
    }catch{response.writeHead(404).end()}
    return
  }
  const report = route==='/data/v07/report.js'
  if (request.method !== 'GET' || !(report || ['/','/index.html','/convert.html','/compare.html','/performance.html'].includes(route))) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200,{ 'Content-Type':(report?'text/javascript':'text/html')+'; charset=utf-8','Cache-Control':'no-store' })
  response.end(readFileSync(route==='/'?page:new URL('../docs'+route,import.meta.url)))
})
server.listen(Number(process.env.PORT ?? 4173),'127.0.0.1',() => {
  console.log('Chuzhao3D · http://127.0.0.1:' + server.address().port + '/')
})
