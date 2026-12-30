import type { ReactNode } from 'react'

/** What to open first, when one drop holds different kinds of files. */
export type Focus = 'photos' | 'pdf' | 'join' | 'media' | 'archive' | 'text'
export interface SortChoice { focus: Focus; title: string; detail: string; action: string; tone: string }

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`

/** The choices a drop offers: one per kind of file, plus "join into one PDF" when photos and PDFs came together. */
export function sortChoices(c: { photos: string[]; pdfs: string[]; media: { video: number; audio: number; names: string[] }; archives: string[]; texts: string[] }): SortChoice[] {
  const out: SortChoice[] = []
  if (c.photos.length) out.push({ focus: 'photos', title: n(c.photos.length, 'photo'), detail: [...new Set(c.photos)].join(', '), action: 'Convert, crop, resize', tone: 'var(--orange)' })
  if (c.pdfs.length) out.push({ focus: 'pdf', title: n(c.pdfs.length, 'PDF'), detail: 'PDF', action: 'Compress, split, pictures', tone: 'var(--rust)' })
  if (c.photos.length && c.pdfs.length) out.push({ focus: 'join', title: 'Join into one PDF', detail: `${n(c.photos.length, 'photo')} and ${n(c.pdfs.length, 'PDF')}`, action: 'Merge in order', tone: 'var(--rust)' })
  const m = c.media
  if (m.video + m.audio) out.push({ focus: 'media', title: [m.video ? n(m.video, 'video') : '', m.audio ? n(m.audio, 'sound clip') : ''].filter(Boolean).join(' and '), detail: [...new Set(m.names)].join(', '), action: 'Convert, trim, make a GIF', tone: 'var(--blue)' })
  if (c.archives.length) out.push({ focus: 'archive', title: n(c.archives.length, 'archive'), detail: [...new Set(c.archives)].join(', '), action: 'Open or repack', tone: 'var(--teal)' })
  if (c.texts.length) out.push({ focus: 'text', title: n(c.texts.length, 'text file'), detail: [...new Set(c.texts)].join(', '), action: 'Make a PDF', tone: 'var(--rust)' })
  return out
}

/** One screen, one question: you dropped different kinds of files, which first? Nothing is left out; the rest waits. */
export function Sort({ choices, onPick, onClear, extra }: { choices: SortChoice[]; onPick: (f: Focus) => void; onClear: () => void; extra?: ReactNode }) {
  return (
    <main className="sort">
      <h2>What first?</h2>
      <p className="sort-sub">You dropped different kinds of files. Pick one to work on. The rest stay here, you can come back for them.</p>
      <ul className="sort-list">
        {choices.map((c) => (
          <li key={c.focus}>
            <button type="button" className="sort-card" style={{ '--tone': c.tone } as React.CSSProperties} onClick={() => onPick(c.focus)}>
              <span className="sort-dot" aria-hidden="true" />
              <span className="sort-text"><b>{c.title}</b><small>{c.detail}</small><small className="sort-act">{c.action}</small></span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            </button>
          </li>
        ))}
      </ul>
      {extra}
      <button type="button" className="link solo" onClick={onClear}>Start over</button>
    </main>
  )
}
