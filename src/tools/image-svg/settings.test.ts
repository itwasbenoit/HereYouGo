import { describe, expect, it } from 'vitest'
import { DEFAULT_TRACE, finishSvg, withLook } from './settings.ts'

describe('trace settings', () => {
  it('each look moves colours and the backdrop to what suits it', () => {
    expect(withLook(DEFAULT_TRACE, 'photo')).toMatchObject({ colors: 64, clear: false })
    expect(withLook(DEFAULT_TRACE, 'bw')).toMatchObject({ colors: 2, clear: true })
  })
})

describe('finishSvg', () => {
  const svg = '<?xml version="1.0"?>\n<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="10" height="5">\n<path d="M0,0Z" fill="#FFFFFF"/>\n<path d="M1,1Z" fill="#DC1E1E"/>\n</svg>'
  it('sizes the svg and keeps the shapes in place', () => {
    const out = finishSvg(svg, 100, 50, [10, 5])
    expect(out).toContain('<svg width="100" height="50" viewBox="0 0 10 5" version="1.1"')
    expect(out).not.toContain('width="10"')
  })
  it('drops the first shape only when it is the backdrop colour', () => {
    expect(finishSvg(svg, 10, 5, [10, 5], { r: 255, g: 255, b: 255 })).not.toContain('#FFFFFF')
    expect(finishSvg(svg, 10, 5, [10, 5], { r: 0, g: 0, b: 0 })).toContain('#FFFFFF')
  })
})
