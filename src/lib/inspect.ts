// Cheap, byte-level facts about an image that change what a conversion will do to it.
import type { ImageFormat } from '../tools/image-convert/formats.ts'

export interface ImageFacts { alpha?: boolean; animated?: boolean }

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))

export function inspectImage(format: ImageFormat, b: Uint8Array): ImageFacts {
  if (format === 'png' && b.length > 26) {
    const colorType = b[25]
    if (colorType === 4 || colorType === 6) return { alpha: true }
    // palette/gray PNGs can still carry transparency in a tRNS chunk
    for (let i = 33; i < Math.min(b.length - 4, 4096); i++) if (b[i] === 0x74 && ascii(b, i, i + 4) === 'tRNS') return { alpha: true }
    return { alpha: false }
  }
  if (format === 'webp' && b.length >= 21 && ascii(b, 12, 16) === 'VP8X') {
    const flags = b[20]
    return { alpha: !!(flags & 0x10), animated: !!(flags & 0x02) }
  }
  if (format === 'gif') {
    // Each frame is preceded by a Graphic Control Extension (21 F9 04). More than one means animation.
    let frames = 0
    for (let i = 0; i < b.length - 3; i++) if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 0x04) frames++
    return { animated: frames > 1, alpha: true }
  }
  return {}
}
