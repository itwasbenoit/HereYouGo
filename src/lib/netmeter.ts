// The "0 bytes uploaded" indicator. Honest scope: it counts what THIS page (and its workers) send out via
// fetch, XHR and sendBeacon. The hard guarantee is the CSP (`connect-src 'self'`), which the browser enforces;
// this meter makes it visible. Model/engine downloads are GETs and carry no body, so they count as 0 sent.

export interface NetStats { requests: number; uploadedBytes: number }

export function bodyBytes(body: unknown): number {
  if (body == null) return 0
  if (typeof body === 'string') return new TextEncoder().encode(body).length
  if (body instanceof Blob) return body.size
  if (body instanceof ArrayBuffer) return body.byteLength
  if (ArrayBuffer.isView(body)) return body.byteLength
  if (body instanceof URLSearchParams) return new TextEncoder().encode(body.toString()).length
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    let n = 0
    for (const [k, v] of body.entries()) n += k.length + (typeof v === 'string' ? v.length : v.size)
    return n
  }
  return 0
}

let stats: NetStats = { requests: 0, uploadedBytes: 0 }
const listeners = new Set<() => void>()
const emit = () => { stats = { ...stats }; listeners.forEach((l) => l()) }

export const netStats = () => stats
export const subscribeNet = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
/** Merge numbers reported by a worker. */
export function addNet(d: NetStats) {
  stats.requests += d.requests
  stats.uploadedBytes += d.uploadedBytes
  emit()
}

let installed = false
/** Patch the network entry points of the current realm (window or worker). `report` receives each delta. */
export function installNetMeter(report: (delta: NetStats) => void = addNet) {
  if (installed) return
  installed = true
  const hit = (bytes: number) => report({ requests: 1, uploadedBytes: bytes })

  const f = globalThis.fetch?.bind(globalThis)
  if (f) {
    globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
      if (method !== 'GET' && method !== 'HEAD') hit(bodyBytes(init?.body))
      return f(input, init)
    }
  }
  if (typeof XMLHttpRequest !== 'undefined') {
    const send = XMLHttpRequest.prototype.send
    XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
      hit(bodyBytes(body))
      return send.call(this, body as XMLHttpRequestBodyInit | null | undefined)
    }
  }
  if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
    const beacon = navigator.sendBeacon.bind(navigator)
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => { hit(bodyBytes(data)); return beacon(url, data) }
  }
}
