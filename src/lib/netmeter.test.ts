import { describe, expect, it } from 'vitest'
import { bodyBytes } from './netmeter.ts'

describe('bodyBytes', () => {
  it('measures request bodies', () => {
    expect(bodyBytes(null)).toBe(0)
    expect(bodyBytes('héllo')).toBe(6)
    expect(bodyBytes(new Blob([new Uint8Array(1000)]))).toBe(1000)
    expect(bodyBytes(new Uint8Array(12))).toBe(12)
  })
})
