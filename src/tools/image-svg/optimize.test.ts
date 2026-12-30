import { describe, expect, it } from 'vitest'
import { DEFAULT_OPTIMIZE, optimizeSvg, svgoConfig } from './optimize.ts'

const messy = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Illustrator -->
<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" onload="alert(1)">
  <metadata>junk</metadata>
  <script>alert(1)</script>
  <g id="layer_1"><path id="shape" d="M 10.123456 10.000000 L 20.987654 10.000000 L 20.987654 20.000000 Z" fill="#FF0000"/></g>
</svg>`

describe('optimizeSvg', () => {
  it('shrinks, rounds, and drops scripts, comments and editor data', async () => {
    const r = await optimizeSvg(messy)
    expect(r.after).toBeLessThan(r.before)
    expect(r.svg).not.toMatch(/script|alert|Generator|metadata/)
    expect(r.svg).toContain('viewBox="0 0 48 48"')
    expect(r.svg).not.toContain('10.123456')
  })
  it('responsive drops the size, keepIds keeps names', async () => {
    const r = await optimizeSvg(messy, { ...DEFAULT_OPTIMIZE, responsive: true, keepIds: true })
    expect(r.svg).not.toMatch(/\swidth=/)
    expect(r.svg).toContain('id="shape"')
  })
  it('returns the original when it cannot do better', async () => {
    const tiny = '<svg xmlns="http://www.w3.org/2000/svg"/>'
    expect((await optimizeSvg(tiny)).svg).toBe(tiny)
  })
  it('config follows the settings', () => {
    expect(svgoConfig({ ...DEFAULT_OPTIMIZE, precision: 1 }).floatPrecision).toBe(1)
  })
})
