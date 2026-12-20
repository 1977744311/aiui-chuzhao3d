// Browser worker. No fetch, file handles or remote resource fallbacks.
import {WebIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer/decoder'
export const createCanvas=(w,h)=>new OffscreenCanvas(w,h)
export const decodeImage=(bytes,type)=>createImageBitmap(new Blob([bytes],{type}))
export const makeIO=()=>new WebIO().registerExtensions(ALL_EXTENSIONS)
export async function fileData(file){
  if(!file||!file.size||file.size>48*1024*1024)throw new Error('浏览器版本接受 48 MiB 以内的独立 GLB。大文件可用命令行工具。')
  const bytes=new Uint8Array(await file.arrayBuffer())
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
  return {name:file.name,bytes,sha256}
}
export async function registerDecoders(io,used) {
  if(used.has('KHR_draco_mesh_compression'))throw new Error('此文件使用了 Draco 压缩。请使用仓库里的命令行工具，或重新导出未压缩的 GLB。')
  if(used.has('EXT_meshopt_compression')||used.has('KHR_meshopt_compression')){
    await MeshoptDecoder.ready
    io.registerDependencies({'meshopt.decoder':MeshoptDecoder})
  }
}
export async function encodePNG(canvas){return new Uint8Array(await (await canvas.convertToBlob({type:'image/png'})).arrayBuffer())}
