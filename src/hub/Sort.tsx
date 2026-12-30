import type { ReactNode } from 'react'
import { t } from '../i18n/index.ts'

/** What to open first, when one drop holds different kinds of files. */
export type Focus = 'photos' | 'pdf' | 'join' | 'media' | 'archive' | 'text'
export interface SortChoice { focus: Focus; title: string; detail: string; action: string; tone: string }

const photos = (k: number) => t('{n, plural, one {# photo} other {# photos}}', { n: k })
const pdfs = (k: number) => t('{n, plural, one {# PDF} other {# PDFs}}', { n: k })
const videos = (k: number) => t('{n, plural, one {# video} other {# videos}}', { n: k })
const clips = (k: number) => t('{n, plural, one {# sound clip} other {# sound clips}}', { n: k })
const archives = (k: number) => t('{n, plural, one {# archive} other {# archives}}', { n: k })
const textFiles = (k: number) => t('{n, plural, one {# text file} other {# text files}}', { n: k })

/** The choices a drop offers: one per kind of file, plus "join into one PDF" when photos and PDFs came together. */
export function sortChoices(c: { photos: string[]; pdfs: string[]; media: { video: number; audio: number; names: string[] }; archives: string[]; texts: string[] }): SortChoice[] {
  const out: SortChoice[] = []
  if (c.photos.length) out.push({ focus: 'photos', title: photos(c.photos.length), detail: [...new Set(c.photos)].join(', '), action: t('Convert, crop, resize'), tone: 'var(--orange)' })
  if (c.pdfs.length) out.push({ focus: 'pdf', title: pdfs(c.pdfs.length), detail: 'PDF', action: t('Compress, split, pictures'), tone: 'var(--rust)' })
  if (c.photos.length && c.pdfs.length) out.push({ focus: 'join', title: t('Join into one PDF'), detail: t('{a} and {b}', { a: photos(c.photos.length), b: pdfs(c.pdfs.length) }), action: t('Merge in order'), tone: 'var(--rust)' })
  const m = c.media
  if (m.video + m.audio) out.push({ focus: 'media', title: m.video && m.audio ? t('{a} and {b}', { a: videos(m.video), b: clips(m.audio) }) : m.video ? videos(m.video) : clips(m.audio), detail: [...new Set(m.names)].join(', '), action: t('Convert, trim, make a GIF'), tone: 'var(--blue)' })
  if (c.archives.length) out.push({ focus: 'archive', title: archives(c.archives.length), detail: [...new Set(c.archives)].join(', '), action: t('Open or repack'), tone: 'var(--teal)' })
  if (c.texts.length) out.push({ focus: 'text', title: textFiles(c.texts.length), detail: [...new Set(c.texts)].join(', '), action: t('Make a PDF'), tone: 'var(--rust)' })
  return out
}

/** One screen, one question: you dropped different kinds of files, which first? Nothing is left out; the rest waits. */
export function Sort({ choices, onPick, onClear, extra }: { choices: SortChoice[]; onPick: (f: Focus) => void; onClear: () => void; extra?: ReactNode }) {
  return (
    <main className="sort">
      <h2>{t('What first?')}</h2>
      <p className="sort-sub">{t('You dropped different kinds of files. Pick one to work on. The rest stay here, you can come back for them.')}</p>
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
      <button type="button" className="link solo" onClick={onClear}>{t('Start over')}</button>
    </main>
  )
}
