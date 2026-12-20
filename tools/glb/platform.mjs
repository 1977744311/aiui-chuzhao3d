// Node binding for the desktop converter. This file is never in the SDK.
import {readFile,stat} from 'node:fs/promises'
import {basename} from 'node:path'
import {createHash} from 'node:crypto'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {loadImage} from '@napi-rs/canvas'
export {createCanvas} from '@napi-rs/canvas'
export const decodeImage=bytes=>loadImage(Buffer.from(bytes))
export const makeIO=()=>new NodeIO().registerExtensions(ALL_EXTENSIONS)
export async function fileData(path) {
  const s=await stat(path)
  if(!s.isFile()||s.size>128*1024*1024)throw new Error('Use a self-contained GLB up to 128 MiB')
  const bytes=await readFile(path)
  return {bytes,name:basename(path),sha256:createHash('sha256').update(bytes).digest('hex')}
}
export async function registerDecoders(io,used) {
  if(used.has('KHR_draco_mesh_compression')){
    const {default:draco}=await import('draco3dgltf')
    io.registerDependencies({'draco3d.decoder':await draco.createDecoderModule()})
  }
  if(used.has('EXT_meshopt_compression')||used.has('KHR_meshopt_compression')){
    const {MeshoptDecoder}=await import('meshoptimizer')
    await MeshoptDecoder.ready
    io.registerDependencies({'meshopt.decoder':MeshoptDecoder})
  }
}
export async function encodePNG(canvas){return new Uint8Array(canvas.toBuffer('image/png'))}
