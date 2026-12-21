/** World: X right, Y up, Z away from the default camera. Degrees and seconds. */
export type Vec3 = readonly [number, number, number]
export type Vec2 = readonly [number, number]
export type Backend = 'wasm' | 'js'
export type Quality = 'gloss' | 'flat' | 'auto'
export type Hex = `#${string}`

export interface Camera {
  target?: Vec3
  yaw?: number
  pitch?: number
  roll?: number
  distance?: number
  zoom?: number
}
export type Visibility = 'depth' | 'contour' | 'painter'
export interface SceneOptions {
  reuse?: boolean
  /** Cache unit materials for small, opaque gloss ellipsoids on compatible Ink hosts. Defaults to true. */
  materialCache?: boolean
  capacity?: 144 | 1024
  visibility?: Visibility
  width?: number
  height?: number
  cx?: number
  cy?: number
  near?: number
  light?: Vec3
  quality?: Quality
  /** Drawing budget for auto quality, not a frame limiter. Defaults to 25/40/60 by visibility. */
  targetFPS?: number
  backend?: Backend | 'auto'
}
export interface MaterialCacheStats {
  /** Number of atlas slots currently in use, including pending/vector fallback entries. */
  entries: number
  pending: boolean
  eligible: number
  hits: number
  built: number
  evicted: number
}
export interface FrameStats {
  visibility: Visibility
  backend: Backend
  fallback: null | 'unavailable' | 'groups' | 'parts'
  quality: Quality
  /** Present only when auto shading was used. drawMs excludes presentation. */
  auto?: {
    targetFPS: number
    level: 'full' | 'balanced' | 'economy'
    simplified: number
    drawMs: number
  }
  submitted: number
  drawn: number
  culled: number
  packed: number
}
export interface Projection {
  x: number
  y: number
  s: number
  zc: number
}
export interface Pose {
  position?: Vec3
  yaw?: number
  lean?: number
  spin?: number
  pivot?: number
  scale?: number
  stretch?: Vec2
  shift?: Vec2
  breath?: number
}

export interface MaterialOptions {
  color?: Hex
  tones?: readonly [Hex,Hex,Hex,Hex]
  edge?: Hex
  lineWidth?: number
  opacity?: number
  shine?: Hex | false
}
declare const preparedMaterial: unique symbol
export interface Material { readonly [preparedMaterial]: true }
export type Paint = Material | MaterialOptions | Hex
export interface Stroke {
  color?: string
  width?: number
  lift?: number
}
export interface Surface {
  decal(azimuth: number, elevation: number, paint: (ctx: CanvasRenderingContext2D, scale: number) => void): boolean
  stroke(points: readonly Vec2[], style?: Stroke): boolean
  band(elevation: number, style?: Stroke & { steps?: number }): boolean
}
type Style = {
  color?: Hex
  material?: Paint
  bias?: number
} & ({ breathe?: boolean, surface?: never } | { breathe?: false, surface: (surface: Surface) => void })
export type HalfAxes = readonly [Vec3, Vec3, Vec3]
export type Ellipsoid = Style & { center?: Vec3 } & (
  { axes: HalfAxes, radii?: never, tilt?: never, splay?: never } |
  { axes?: never, radii?: Vec3, tilt?: number, splay?: number }
)
export type Segment = Style & { from: Vec3, to: Vec3, radius: number }
export interface Part {
  move(center: Vec3): this
  shape(radii: Vec3, tilt?: number, splay?: number): this
  axes(axes: HalfAxes): this
  endpoints(from: Vec3, to: Vec3, radius: number): this
  paint(value: Paint): this
}
export interface Model {
  readonly count: number
  setPose(change: Pose): this
  ellipsoid(options?: Ellipsoid): Part
  segment(options: Segment): Part
}
export interface Scene {
  readonly disposed: boolean
  dispose(): void
  /** Reset this scene's automatic shading to full after a pause or model change. */
  resetQuality(): void
  /** Snapshot of the shared atlas pool, or null if this scene does not participate. */
  getMaterialCacheStats(): MaterialCacheStats | null
  readonly visibility: Visibility
  readonly backend: Backend
  /** Write a 16-double camera header and up to 22 doubles per submitted ellipsoid. Returns visible record count. */
  projectEllipsoids(camera: Camera, models: readonly Model[], out: Float64Array): number
  project(camera: Camera, points: readonly Vec3[]): (Projection | null)[]
  draw(ctx: CanvasRenderingContext2D, camera: Camera, models: readonly Model[], quality?: Quality): FrameStats
}

export function clearSceneCache(): void
export function createScene(options?: SceneOptions): Scene
export function createModel(pose?: Pose): Model
export function material(value: Paint): Material
export function lerpCamera(from: Camera, to: Camera, t: number): Required<Camera>
export type Easing = 'lin' | 'io' | 'in' | 'out' | 'snap' | 'back' | 'soft' | 'whip' | 'step'
export type TrackKey = readonly [seconds: number, value: number, easing?: Easing]
export function ease(name: Easing, t: number): number
export function sampleTrack(keys: readonly TrackKey[], seconds: number, loop?: boolean): number
export interface Spring {
  readonly value: number
  readonly velocity: number
  step(target: number, seconds: number): number
  kick(impulse: number): void
  reset(value?: number): void
}
export function createSpring(initial?: number, options?: { stiffness?: number, damping?: number }): Spring

export interface Mark { at: Vec2, radius: number, color: Hex, radiusY?:number, tilt?:number, offset?:Vec2, arc?:Vec2, width?:number, text?:string }
export interface ChannelTrack {
  channel: 'x' | 'y' | 'z' | 'yaw' | 'lean' | 'spin' | 'scale' | 'breath'
  keys: readonly TrackKey[]
  loop?: boolean
}
export type NamedPart = { id: string, marks?: readonly Mark[], surface?: never } &
  ((Ellipsoid & {kind?:'ellipsoid'}) | (Segment & {kind:'segment'}))
export interface AssemblyAsset {
  format: 'chuzhao3d/1'
  name?: string
  groups: readonly { id: string, pose?: Pose, tracks?: readonly ChannelTrack[], parts: readonly NamedPart[] }[]
}
export interface Assembly {
  readonly models: readonly Model[]
  group(id: string): Model | undefined
  part(id: string): Part | undefined
  sample(seconds: number): this
  snapshot(): {id:string,group:string,center:Vec3,axes:HalfAxes,color:Hex,opacity:number,hasMarks:boolean}[]
  draw(ctx: CanvasRenderingContext2D, scene: Scene, camera?: Camera, seconds?: number, quality?: Quality): FrameStats
}
export function createAssembly(asset: AssemblyAsset): Assembly

/** An optional rigidly rigged ellipsoid assembly generated by the desktop converter. */
export interface ToonAsset {
  format:'chuzhao3d/toon-1'
  name:string
  model: AssemblyAsset
  slots: ReadonlyArray<{id:string,node:number,map?:number}>
  clips: ReadonlyArray<{name:string,duration:number}>
  [k:string]:unknown
}
export type ToonStyle = 'plain' | 'grain'
export interface ToonPlayer {
  readonly workspaceBytes:number
  readonly clips:ReadonlyArray<{readonly name:string;readonly duration:number}>
  readonly styles:readonly ToonStyle[]
  readonly disposed:boolean
  draw(ctx:CanvasRenderingContext2D,options?:{camera?:Camera,clip?:number|string,time?:number,loop?:boolean,detail?:ToonStyle | boolean,clear?:boolean,mono?:boolean}):FrameStats
  dispose():void
}
export function createToonPlayer(asset:ToonAsset,options?:Pick<SceneOptions,'width'|'height'|'cx'|'cy'|'backend'|'visibility'>):ToonPlayer
