import { describe, expect, it } from 'vitest'
import { archiveBase, cleanEntries, folderOf, isJunk, matching, nameOf, safePath, zipName } from './entries.ts'

describe('archive entries', () => {
  it('recognises Mac junk', () => {
    expect(isJunk('__MACOSX/a/._b.txt')).toBe(true)
    expect(isJunk('d/._b.txt')).toBe(true)
    expect(isJunk('d/.DS_Store')).toBe(true)
    expect(isJunk('d/b.txt')).toBe(false)
  })
  it('makes paths safe', () => {
    expect(safePath('../../etc/passwd')).toBe('etc/passwd')
    expect(safePath('/abs/x.txt')).toBe('abs/x.txt')
    expect(safePath('C:\\win\\x.txt')).toBe('win/x.txt')
    expect(safePath('./a//b')).toBe('a/b')
  })
  it('cleans, de-duplicates and sorts', () => {
    const r = cleanEntries([{ path: 'b/10.txt', size: 1 }, { path: 'b/2.txt', size: 1 }, { path: '._x', size: 1 }, { path: 'b/2.txt', size: 9 }, { path: 'a.txt', size: 1 }])
    expect(r.map((e) => e.path)).toEqual(['a.txt', 'b/2.txt', 'b/10.txt'])
  })
  it('filters and splits paths', () => {
    expect(matching([{ path: 'A/Foo.TXT', size: 1 }, { path: 'b', size: 1 }], 'foo')).toHaveLength(1)
    expect(folderOf('a/b/c.txt')).toBe('a/b'); expect(folderOf('c.txt')).toBe(''); expect(nameOf('a/b/c.txt')).toBe('c.txt')
  })
  it('names the zip', () => {
    expect(archiveBase('photos.tar.gz')).toBe('photos')
    expect(archiveBase('backup.7z')).toBe('backup')
    expect(zipName(['x.rar'])).toBe('x.zip'); expect(zipName(['a', 'b'])).toBe('hereyougo.zip')
  })
})
