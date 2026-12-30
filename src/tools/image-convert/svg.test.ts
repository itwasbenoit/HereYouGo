import { describe, expect, it } from 'vitest'
import { sniff } from './formats.ts'
import { lengthPx, naturalSize, withSize, workingSize } from './svg.ts'

const bytes = (s: string) => new TextEncoder().encode(s)

describe('SVG detection', () => {
  it('finds svg after an XML line, comments and a DOCTYPE', () => {
    expect(sniff(bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('svg')
    expect(sniff(bytes('\ufeff<?xml version="1.0"?>\n<!-- Generator: x -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [ <!ENTITY a "b"> ]>\n<svg viewBox="0 0 1 1"/>'))).toBe('svg')
  })
  it('does not take web pages, XML or plain text for SVG', () => {
    expect(sniff(bytes('<html><body><svg></svg></body></html>'))).toBeNull()
    expect(sniff(bytes('<?xml version="1.0"?><feed></feed>'))).toBeNull()
    expect(sniff(bytes('hello <svg>'))).toBeNull()
    expect(sniff(bytes('<svgfoo>'))).toBeNull()
  })
})

describe('SVG size', () => {
  it('reads lengths', () => {
    expect(lengthPx('120')).toBe(120)
    expect(lengthPx('1in')).toBe(96)
    expect(lengthPx('50%')).toBeNull()
    expect(lengthPx(undefined)).toBeNull()
  })
  it('uses width and height, else the viewBox, else nothing', () => {
    expect(naturalSize('<svg width="24" height="12"/>')).toMatchObject({ w: 24, h: 12 })
    expect(naturalSize('<svg viewBox="0 0 100 50"/>')).toMatchObject({ w: 100, h: 50 })
    expect(naturalSize('<svg width="200" viewBox="0 0 100 50"/>')).toMatchObject({ w: 200, h: 100 })
    expect(naturalSize('<svg width="100%" height="100%"/>')).toBeNull()
  })
  it('draws small art bigger and huge art smaller', () => {
    expect(workingSize(24, 24)).toEqual([1024, 1024])
    expect(workingSize(2000, 1000)).toEqual([2000, 1000])
    expect(workingSize(8192, 4096)).toEqual([4096, 2048])
  })
  it('sets an exact size and a viewBox, without touching stroke-width', () => {
    const out = withSize('<svg width="24" height="24" stroke-width="2" xmlns="x"><path/></svg>', 1024, 1024, '0 0 24 24')
    expect(out).toBe('<svg width="1024" height="1024" viewBox="0 0 24 24" stroke-width="2" xmlns="x"><path/></svg>')
    expect(withSize('<svg viewBox="0 0 1 1"/>', 10, 10, '0 0 1 1')).toBe('<svg width="10" height="10" viewBox="0 0 1 1"/>')
  })
})
