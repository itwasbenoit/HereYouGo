// The model runtime (ONNX Runtime Web, WebAssembly). Worker side only. The .wasm is our own file, served from our own
// address like every other engine, so the page's rules (connect-src 'self') hold.
import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

export { ort }

/** Threads need the page to be cross-origin isolated (the AI tool pages are). Without it one thread still works. */
export async function openSession(model: ArrayBuffer): Promise<ort.InferenceSession> {
  ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href }
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency ?? 2) - 1)) : 1
  return ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
}

/** The runtime starts helper threads from this same file. They must not run the code of the tool. */
export const isRuntimeThread = () => (self.name ?? '').startsWith('em-pthread')
