/** Optional, standalone player for converted assets. No GLB loader runs on the glasses. */
export interface MeshCamera {
  target?:readonly [number,number,number]
  yaw?:number
  pitch?:number
  roll?:number
  distance?:number
  zoom?:number
}
export interface MeshFrame {
  /** Zero-based index or exact name. Omit or set to -1 for the rest pose. */
  clip?:number|string
  time?:number
  loop?:boolean
  lighting?:number
  smooth?:boolean
  mono?:boolean
  camera?:MeshCamera
}
export interface MeshStats {
  backend:'wasm'
  triangles:number
  /** Triangles with a nonempty projected bounding box, before occlusion. */
  drawn:number
  clip:number
  time:number
  workspaceBytes:number
}
export interface MeshPlayer {
  readonly clips:ReadonlyArray<{readonly name:string;readonly duration:number}>
  /** Shared storage for the latest rendered frame. Copy pixels before the next render. */
  readonly pixels:Uint8ClampedArray|null
  readonly workspaceBytes:number
  readonly disposed:boolean
  render(frame?:MeshFrame):MeshStats
  draw(context:Pick<CanvasRenderingContext2D,'createImageData'|'putImageData'>,frame?:MeshFrame):MeshStats
  dispose():void
}
export function createMeshPlayer(asset:unknown,options?:{
  width?:number
  height?:number
  cx?:number
  cy?:number
  near?:number
}):MeshPlayer
