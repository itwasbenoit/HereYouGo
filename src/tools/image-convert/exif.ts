// Copy a photo's details (date, camera, location) from the original into the new file. Without this the new file has none:
// re-drawing a picture on a canvas starts it from nothing, which is also why location is gone by default.
// Reads the EXIF block from JPEG, PNG, WebP, HEIC and AVIF; writes it into JPEG and PNG (WebP cannot be written here).

const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1]
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
const tag4 = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3])
const EXIF_HEAD = [0x45, 0x78, 0x69, 0x66, 0, 0] // "Exif\0\0"
const hasExifHead = (b: Uint8Array, i: number) => EXIF_HEAD.every((v, k) => b[i + k] === v)
const isTiff = (b: Uint8Array) => b.length > 8 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a))
const ok = (t: Uint8Array | null) => (t && isTiff(t) ? t : null)

const fromJpeg = (b: Uint8Array): Uint8Array | null => {
  let i = 2
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1], len = u16(b, i + 2)
    if (marker === 0xda) break
    if (marker === 0xe1 && hasExifHead(b, i + 4)) return b.slice(i + 10, i + 2 + len)
    i += 2 + len
  }
  return null
}

const fromPng = (b: Uint8Array): Uint8Array | null => {
  let i = 8
  while (i + 12 <= b.length) {
    const len = u32(b, i), type = tag4(b, i + 4)
    if (type === 'eXIf') return b.slice(i + 8, i + 8 + len)
    if (type === 'IEND') break
    i += 12 + len
  }
  return null
}

const fromWebp = (b: Uint8Array): Uint8Array | null => {
  let i = 12
  while (i + 8 <= b.length) {
    const type = tag4(b, i), len = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)
    if (type === 'EXIF') { const at = hasExifHead(b, i + 8) ? i + 14 : i + 8; return b.slice(at, i + 8 + len) }
    i += 8 + len + (len & 1)
  }
  return null
}

/** HEIC and AVIF: find the item of type Exif in the `meta` box, then read it from wherever `iloc` says it is. */
async function fromIso(file: Blob): Promise<Uint8Array | null> {
  let pos = 0
  while (pos + 8 <= file.size) {
    const h = new Uint8Array(await file.slice(pos, pos + 16).arrayBuffer())
    let size = u32(h, 0), head = 8
    const type = tag4(h, 4)
    if (size === 1) { size = u32(h, 12); head = 16 } else if (size === 0) size = file.size - pos
    if (size < head) return null
    if (type === 'meta') return fromMeta(file, new Uint8Array(await file.slice(pos + head, pos + Math.min(size, 4_000_000)).arrayBuffer()))
    pos += size
  }
  return null
}

async function fromMeta(file: Blob, m: Uint8Array): Promise<Uint8Array | null> {
  const boxes = (b: Uint8Array, from: number) => {
    const out: { type: string; at: number; end: number }[] = []
    for (let i = from; i + 8 <= b.length;) {
      const size = u32(b, i)
      if (size < 8) break
      out.push({ type: tag4(b, i + 4), at: i + 8, end: Math.min(b.length, i + size) })
      i += size
    }
    return out
  }
  const top = boxes(m, 4) // `meta` is a full box: 4 bytes of version and flags first
  const iinf = top.find((x) => x.type === 'iinf'), iloc = top.find((x) => x.type === 'iloc')
  if (!iinf || !iloc) return null
  // which item is the Exif one
  let exifId = -1
  const iv = m[iinf.at]
  for (const e of boxes(m, iinf.at + 4 + (iv === 0 ? 2 : 4))) {
    if (e.type !== 'infe') continue
    const v = m[e.at]
    if (v >= 2) { const id = v === 2 ? u16(m, e.at + 4) : u32(m, e.at + 4); if (tag4(m, e.at + (v === 2 ? 8 : 10)) === 'Exif') exifId = id }
  }
  if (exifId < 0) return null
  // where it is
  const v = m[iloc.at]
  const offSize = m[iloc.at + 4] >> 4, lenSize = m[iloc.at + 4] & 15, baseSize = m[iloc.at + 5] >> 4, idxSize = v === 1 || v === 2 ? m[iloc.at + 5] & 15 : 0
  let p = iloc.at + 6
  const num = (n: number) => { let x = 0; for (let k = 0; k < n; k++) x = x * 256 + m[p + k]; p += n; return x }
  const count = v < 2 ? num(2) : num(4)
  for (let n = 0; n < count; n++) {
    const id = v < 2 ? num(2) : num(4)
    const method = v === 1 || v === 2 ? num(2) & 15 : 0
    num(2)
    const base = num(baseSize), extents = num(2)
    for (let k = 0; k < extents; k++) {
      if (idxSize) num(idxSize)
      const offset = num(offSize), length = num(lenSize)
      if (id !== exifId || method !== 0 || length < 8 || length > 1_000_000) continue
      const d = new Uint8Array(await file.slice(base + offset, base + offset + length).arrayBuffer())
      return d.slice(4 + u32(d, 0)) // the first four bytes say how far the TIFF header is
    }
  }
  return null
}

/** The EXIF block (a TIFF) of an image file, or null when there is none. */
export async function readExif(file: Blob): Promise<Uint8Array | null> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  try {
    if (head[0] === 0xff && head[1] === 0xd8) return ok(fromJpeg(new Uint8Array(await file.slice(0, 1_000_000).arrayBuffer())))
    if (head[0] === 0x89 && head[1] === 0x50) return ok(fromPng(new Uint8Array(await file.slice(0, 4_000_000).arrayBuffer())))
    if (tag4(head, 0) === 'RIFF' && tag4(head, 8) === 'WEBP') return ok(fromWebp(new Uint8Array(await file.slice(0, 4_000_000).arrayBuffer())))
    if (tag4(head, 4) === 'ftyp') return ok(await fromIso(file))
  } catch { /* unreadable details are not an error: the picture converts without them */ }
  return null
}

/**
 * The picture has already been turned upright and may be smaller, so the details must say so: orientation becomes
 * "normal" (or the photo would be turned twice) and the stored width and height become the new ones.
 */
export function fixExif(tiff: Uint8Array, w: number, h: number): Uint8Array {
  const t = tiff.slice()
  const le = t[0] === 0x49
  const r16 = (i: number) => (le ? t[i] | (t[i + 1] << 8) : u16(t, i))
  const r32 = (i: number) => (le ? (t[i] | (t[i + 1] << 8) | (t[i + 2] << 16) | (t[i + 3] << 24)) >>> 0 : u32(t, i))
  const w16 = (i: number, v: number) => { if (le) { t[i] = v & 255; t[i + 1] = v >> 8 } else { t[i] = v >> 8; t[i + 1] = v & 255 } }
  const w32 = (i: number, v: number) => { for (let k = 0; k < 4; k++) t[i + (le ? k : 3 - k)] = (v >>> (8 * k)) & 255 }
  const walk = (ifd: number, visit: (tag: number, type: number, at: number) => void) => {
    if (ifd < 8 || ifd + 2 > t.length) return
    const n = r16(ifd)
    for (let k = 0; k < n && ifd + 2 + k * 12 + 12 <= t.length; k++) { const e = ifd + 2 + k * 12; visit(r16(e), r16(e + 2), e + 8) }
  }
  let exifIfd = 0
  walk(r32(4), (tag, type, at) => {
    if (tag === 0x0112 && type === 3) w16(at, 1)
    if (tag === 0x8769) exifIfd = r32(at)
  })
  walk(exifIfd, (tag, type, at) => {
    if (tag !== 0xa002 && tag !== 0xa003) return
    const v = tag === 0xa002 ? w : h
    if (type === 3 && v < 65536) w16(at, v); else if (type === 4) w32(at, v)
  })
  return t
}

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

/** A JPEG with the EXIF block put right after its first marker. null when the block is too big for one JPEG segment. */
export function withExifJpeg(jpeg: Uint8Array, tiff: Uint8Array): Uint8Array | null {
  const len = 2 + 6 + tiff.length
  if (len > 65535 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null
  const out = new Uint8Array(jpeg.length + 2 + len)
  out.set(jpeg.subarray(0, 2), 0)
  out.set([0xff, 0xe1, len >> 8, len & 255, ...EXIF_HEAD], 2)
  out.set(tiff, 12)
  out.set(jpeg.subarray(2), 12 + tiff.length)
  return out
}

/** A PNG with an eXIf chunk right after the header chunk. */
export function withExifPng(png: Uint8Array, tiff: Uint8Array): Uint8Array | null {
  const at = 33 // 8 signature + 25 for IHDR
  if (png.length < at || tag4(png, 12) !== 'IHDR') return null
  const chunk = new Uint8Array(12 + tiff.length)
  const dv = new DataView(chunk.buffer)
  dv.setUint32(0, tiff.length)
  chunk.set([0x65, 0x58, 0x49, 0x66], 4) // "eXIf"
  chunk.set(tiff, 8)
  dv.setUint32(8 + tiff.length, crc32(chunk.subarray(4, 8 + tiff.length)))
  const out = new Uint8Array(png.length + chunk.length)
  out.set(png.subarray(0, at), 0); out.set(chunk, at); out.set(png.subarray(at), at + chunk.length)
  return out
}

/** The converted picture with the original's details put back, or the picture as it was when that is not possible. */
export async function keepDetails(out: Blob, original: Blob, to: 'jpeg' | 'png' | 'webp', w: number, h: number): Promise<Blob> {
  if (to === 'webp') return out
  const tiff = await readExif(original)
  if (!tiff) return out
  const fixed = fixExif(tiff, w, h)
  const bytes = new Uint8Array(await out.arrayBuffer())
  const next = to === 'jpeg' ? withExifJpeg(bytes, fixed) : withExifPng(bytes, fixed)
  return next ? new Blob([next as BlobPart], { type: out.type }) : out
}
