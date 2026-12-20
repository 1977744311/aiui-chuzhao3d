import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'

const page = new URL('../examples/playground.html',import.meta.url)
const server = createServer((request,response) => {
  const route=request.url.split('?')[0]
  if (request.method !== 'GET' || !['/','/index.html','/convert.html'].includes(route)) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200,{ 'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store' })
  response.end(readFileSync(route==='/convert.html'?new URL('../docs/convert.html',import.meta.url):page))
})
server.listen(Number(process.env.PORT ?? 4173),'127.0.0.1',() => {
  console.log('Chuzhao3D · http://127.0.0.1:' + server.address().port + '/')
})
