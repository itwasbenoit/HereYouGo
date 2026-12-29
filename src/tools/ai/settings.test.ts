import { describe, expect, it } from 'vitest'
import { aiActive, aiKey, aiName } from './settings.ts'

describe('smart edit settings', () => {
  it('knows when anything is on', () => {
    expect(aiActive({ background: 'keep', factor: 1 })).toBe(false)
    expect(aiActive({ background: 'remove', factor: 1 })).toBe(true)
    expect(aiActive({ background: 'keep', factor: 2 })).toBe(true)
  })
  it('keys and names follow the job', () => {
    expect(aiKey({ background: 'blur', factor: 4 })).toBe('blur-4')
    expect(aiName('IMG_1.HEIC', { background: 'remove', factor: 1 })).toBe('IMG_1-nobg')
    expect(aiName('a.b.png', { background: 'remove', factor: 4 })).toBe('a.b-nobg-bigger')
    expect(aiName('x.jpg', { background: 'keep', factor: 2 })).toBe('x-bigger')
  })
})
