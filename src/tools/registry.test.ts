import { describe, expect, it } from 'vitest'
import { findTool, liveTools, TOOLS } from './registry.ts'

describe('registry', () => {
  it('has unique slugs', () => {
    const slugs = TOOLS.map((t) => t.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
  })
  it('live tools have an engine and descriptions that fit a search snippet', () => {
    for (const t of liveTools()) {
      expect(t.engine).toBeTruthy()
      expect(t.description.length).toBeLessThanOrEqual(160)
      expect(t.title.length).toBeLessThanOrEqual(70)
    }
  })
  it('only unlists tools that exist, and keeps every group listed', () => {
    const listed = liveTools().filter((t) => t.list !== false)
    expect(liveTools().filter((t) => t.list === false).length).toBeGreaterThan(0)
    for (const g of ['images', 'pdf', 'audio-video', 'archives', 'ai']) expect(listed.some((t) => t.group === g)).toBe(true)
    expect(findTool('/resize-image/')).toBeDefined()
    expect(findTool('/crop-image/')).toBeDefined()
  })
  it('finds tools by path with or without slashes', () => {
    expect(findTool('/heic-to-jpg/')?.to).toBe('jpeg')
    expect(findTool('/heic-to-jpg')?.slug).toBe('heic-to-jpg')
    expect(findTool('/nope')).toBeUndefined()
    expect(findTool('/merge-pdf/')?.action).toBe('merge')
    expect(findTool('/mp4-to-mp3/')?.media?.target).toBe('mp3')
    expect(findTool('/open-archive/')?.archive).toBe('extract')
    expect(findTool('/remove-background/')?.ai?.background).toBe('remove')
    expect(findTool('/upscale-image/')?.ai?.scale).toBe(2)
    expect(findTool('/nope-soon/')).toBeUndefined() // 'soon' tools have no page
  })
})
