import { describe, expect, it } from 'vitest'
import { fixExif, keepDetails, readExif, withExifJpeg, withExifPng } from './exif.ts'

/** A tiny little-endian TIFF: orientation 6 (turned), and a stored size of 4000 × 3000. */
function tiff(): Uint8Array {
  const b = new Uint8Array(8 + 2 + 24 + 4 + 2 + 24 + 4)
  const dv = new DataView(b.buffer)
  b.set([0x49, 0x49, 0x2a, 0]); dv.setUint32(4, 8, true)
  dv.setUint16(8, 2, true)
  dv.setUint16(10, 0x0112, true); dv.setUint16(12, 3, true); dv.setUint32(14, 1, true); dv.setUint16(18, 6, true)
  dv.setUint16(22, 0x8769, true); dv.setUint16(24, 4, true); dv.setUint32(26, 1, true); dv.setUint32(30, 8 + 2 + 24 + 4, true)
  const x = 8 + 2 + 24 + 4
  dv.setUint16(x, 2, true)
  dv.setUint16(x + 2, 0xa002, true); dv.setUint16(x + 4, 4, true); dv.setUint32(x + 6, 1, true); dv.setUint32(x + 10, 4000, true)
  dv.setUint16(x + 14, 0xa003, true); dv.setUint16(x + 16, 4, true); dv.setUint32(x + 18, 1, true); dv.setUint32(x + 22, 3000, true)
  return b
}
const jpeg = (t?: Uint8Array) => {
  const body = [0xff, 0xd8, ...(t ? [0xff, 0xe1, (t.length + 8) >> 8, (t.length + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...t] : []), 0xff, 0xdb, 0, 4, 0, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9]
  return new Uint8Array(body)
}
const png = () => {
  const dv = new DataView(new ArrayBuffer(33 + 12 + 12)); const b = new Uint8Array(dv.buffer)
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); dv.setUint32(8, 13); b.set([0x49, 0x48, 0x44, 0x52], 12); dv.setUint32(33 + 0, 0); b.set([0x49, 0x45, 0x4e, 0x44], 33 + 4)
  return b
}
const orientation = (t: Uint8Array) => new DataView(t.buffer, t.byteOffset).getUint16(18, true)

describe('photo details', () => {
  it('reads the EXIF block from a JPEG, and finds none when there is none', async () => {
    expect(await readExif(new Blob([jpeg(tiff())]))).toEqual(tiff())
    expect(await readExif(new Blob([jpeg()]))).toBeNull()
  })
  it('sets the orientation to normal and the stored size to the new one', () => {
    const t = fixExif(tiff(), 800, 600)
    expect(orientation(t)).toBe(1)
    const dv = new DataView(t.buffer)
    expect(dv.getUint32(8 + 2 + 24 + 4 + 10, true)).toBe(800)
    expect(dv.getUint32(8 + 2 + 24 + 4 + 22, true)).toBe(600)
    expect(orientation(tiff())).toBe(6) // the original block is untouched
  })
  it('puts the details into a JPEG and reads them back', async () => {
    const out = withExifJpeg(jpeg(), tiff())!
    expect(out[2]).toBe(0xff); expect(out[3]).toBe(0xe1)
    expect(await readExif(new Blob([out as BlobPart]))).toEqual(tiff())
  })
  it('puts the details into a PNG, after the header, with a valid chunk', async () => {
    const out = withExifPng(png(), tiff())!
    expect(String.fromCharCode(...out.subarray(37, 41))).toBe('eXIf')
    expect(await readExif(new Blob([out as BlobPart]))).toEqual(tiff())
  })
  it('keeps them end to end, and leaves WebP and detail-less files alone', async () => {
    const kept = await keepDetails(new Blob([jpeg()], { type: 'image/jpeg' }), new Blob([jpeg(tiff())]), 'jpeg', 800, 600)
    expect(orientation((await readExif(kept))!)).toBe(1)
    const plain = new Blob([jpeg()])
    expect(await keepDetails(plain, new Blob([jpeg()]), 'jpeg', 1, 1)).toBe(plain)
    expect(await keepDetails(plain, new Blob([jpeg(tiff())]), 'webp', 1, 1)).toBe(plain)
  })
})
