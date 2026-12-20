// The standard scene's public Wasm ABI remains unchanged. The toon
// rasterizer imports conic directly, but hosts only need prepare here.
export {prepare} from './prepare'
