import { describe, expect, it } from 'vitest'
import { acceptAttr, INPUTS, pickerTypes, outputName, sniff, uniqueNames } from './formats.ts'

const bytes = (...n: (number | string)[]) => new Uint8Array(n.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])))

describe('sniff', () => {
  it('reads magic bytes', () => {
    expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg')
    expect(sniff(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a))).toBe('png')
    expect(sniff(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe('webp')
    expect(sniff(bytes('GIF89a'))).toBe('gif')
    expect(sniff(bytes(0, 0, 0, 0x18, 'ftypheic'))).toBe('heic')
    expect(sniff(bytes(0, 0, 0, 0x18, 'ftypmif1'))).toBe('heic')
    expect(sniff(bytes(0, 0, 0, 0x1c, 'ftypavif'))).toBe('avif')
  })
  it('returns null for non-images (an mp4 also has ftyp)', () => {
    expect(sniff(bytes(0, 0, 0, 0x18, 'ftypmp42'))).toBeNull()
    expect(sniff(bytes('hello world, not an image'))).toBeNull()
  })
})

describe('names', () => {
  it('swaps the extension', () => {
    expect(outputName('IMG_0001.HEIC', 'jpeg')).toBe('IMG_0001.jpg')
    expect(outputName('a.b.png', 'webp')).toBe('a.b.webp')
    expect(outputName('noext', 'png')).toBe('noext.png')
  })
  it('de-duplicates zip entries', () => {
    expect(uniqueNames(['a.jpg', 'A.jpg', 'b.jpg', 'a.jpg'])).toEqual(['a.jpg', 'A (2).jpg', 'b.jpg', 'a (3).jpg'])
  })
})

describe('file picker filter', () => {
  it('offers exactly what we can work with (images, PDFs and videos), with HEIC spelled out for systems that do not know it', () => {
    const a = acceptAttr().split(',')
    for (const x of ['image/heic', '.heic', '.heif', 'image/heif', 'image/webp', '.avif', 'image/png', '.jpg', '.jpeg']) expect(a).toContain(x)
    for (const x of ['video/mp4', '.mov', '.webm']) expect(a).toContain(x)
    expect(a).toContain('.zip'); expect(a).toContain('.rar'); expect(a).toContain('.7z')
    for (const x of ['audio/mpeg', '.m4a', '.wav']) expect(a).toContain(x)
    expect(INPUTS).toContain('heic')
  })
  it('gives the native picker the same list', () => {
    const accept = pickerTypes()[0].accept
    expect(Object.keys(accept)).toContain('image/heic')
    expect(accept['image/jpeg']).toEqual(expect.arrayContaining(['.jpg', '.jpeg']))
  })
})
