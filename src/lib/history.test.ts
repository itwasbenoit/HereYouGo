import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { ago, clearHistory, historyBytes, listHistory, MAX_RECORDS, putHistory, removeHistory, type HistoryRecord } from './history.ts'
import { DEFAULT_PREFS, loadPrefs } from './prefs.ts'

const rec = (n: number, at = n): HistoryRecord => ({ id: `r${n}`, name: `IMG_${n}.HEIC`, outName: `IMG_${n}.jpg`, from: 'heic', to: 'jpeg', inBytes: 3e6, outBytes: 1e6, width: 4032, height: 3024, at, quality: 0.92, thumb: new Uint8Array(15_000).buffer })

describe('history', () => {
  beforeEach(async () => { await clearHistory() })
  it('lists newest first and removes one', async () => {
    await putHistory(rec(1)); await putHistory(rec(3)); await putHistory(rec(2))
    expect((await listHistory()).map((r) => r.id)).toEqual(['r3', 'r2', 'r1'])
    await removeHistory('r2')
    expect((await listHistory()).map((r) => r.id)).toEqual(['r3', 'r1'])
  })
  it('overwrites the same conversion instead of duplicating it', async () => {
    await putHistory(rec(1)); await putHistory({ ...rec(1), outBytes: 500 })
    const all = await listHistory()
    expect(all).toHaveLength(1); expect(all[0].outBytes).toBe(500)
  })
  it('deletes everything', async () => {
    await putHistory(rec(1)); await putHistory(rec(2)); await clearHistory()
    expect(await listHistory()).toEqual([])
  })
  it('keeps only the newest records and stays tiny', async () => {
    for (let i = 1; i <= MAX_RECORDS + 5; i++) await putHistory(rec(i))
    const all = await listHistory()
    expect(all).toHaveLength(MAX_RECORDS)
    expect(all[0].id).toBe(`r${MAX_RECORDS + 5}`)
    expect(historyBytes(all)).toBeLessThan(5 * 1024 * 1024)
  }, 30_000)
})

describe('ago', () => {
  const now = new Date(2026, 5, 20, 15, 0).getTime()
  it('speaks plainly', () => {
    expect(ago(now - 10_000, now)).toBe('Just now')
    expect(ago(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(ago(new Date(2026, 5, 20, 8, 0).getTime(), now)).toBe('Today')
    expect(ago(new Date(2026, 5, 19, 23, 0).getTime(), now)).toBe('Yesterday')
    expect(ago(new Date(2026, 5, 17, 9, 0).getTime(), now)).toBe('3 days ago')
  })
})

describe('prefs', () => {
  it('falls back to defaults when nothing valid is stored', () => {
    expect(loadPrefs()).toEqual(DEFAULT_PREFS)
  })
})
