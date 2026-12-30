import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { IconButton, Thumb } from '../ui/index.ts'
import { acceptAttr } from '../tools/image-convert/formats.ts'
import type { StageItem } from './Stage.tsx'
import { t } from '../i18n/index.ts'

/** Only what needs attention: still working, or failed. A tick on every finished row would be noise, since nearly all of them are. */
const Status = ({ s }: { s: StageItem['status'] }) =>
  s === 'idle' || s === 'done' ? null : (
    <span className={`file-st ${s}`} aria-label={s === 'working' ? t('Working') : t('Failed')}>
      {s === 'working' ? <span className="spin" aria-hidden="true" /> : '!'}
    </span>
  )

export interface FileBarProps {
  items: StageItem[]; selected: string; title: string
  /** the facts about the open file: one quiet line under its name */
  stats?: ReactNode
  /** the view switch, at the right */
  aside?: ReactNode
  onSelect: (id: string) => void; onRemove: (id: string) => void; onAdd: (files: File[]) => void
  /** short notes that belong with the files */
  extra?: ReactNode
}

/**
 * The top of the stage, the same for photos, PDFs and videos. Left: the open file's picture, its name and one line of
 * facts. Right: the view switch, "add files" and "remove". With several files the name opens a menu to switch between
 * them, so the bar stays one calm row however many files there are.
 */
export function FileBar({ items, selected, title, stats, aside, onSelect, onRemove, onAdd, extra }: FileBarProps) {
  const sel = items.find((i) => i.id === selected)
  const many = items.length > 1
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector<HTMLButtonElement>('.file-pick')?.focus() } }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    root.current?.querySelector<HTMLButtonElement>('.file-menu [aria-checked=true]')?.focus()
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  useEffect(() => { if (!many) setOpen(false) }, [many])

  const arrows = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const els = [...(root.current?.querySelectorAll<HTMLButtonElement>('.file-menu .file-opt') ?? [])]
    const at = els.indexOf(document.activeElement as HTMLButtonElement)
    els[(at + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus()
  }

  return (
    <div className="stage-top" ref={root}>
      <div className="stage-id">
        {sel && <Thumb src={sel.out?.url ?? sel.preview?.url} size={44} />}
        <div className="stage-text">
          {many ? (
            <button type="button" className="file-pick" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
              <span title={title}>{title}</span>
              <span className="file-count">{t('{n, plural, one {# file} other {# files}}', { n: items.length })}</span>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5" /></svg>
            </button>
          ) : <h2 title={title}>{title}</h2>}
          {stats}
          {many && open && (
            <div id={id} className="file-menu" role="menu" aria-label={t('Your files')} onKeyDown={arrows}>
              {items.map((it) => (
                <div key={it.id} className="file-row">
                  <button type="button" role="menuitemradio" aria-checked={it.id === selected} className="file-opt" onClick={() => { onSelect(it.id); setOpen(false) }}>
                    <Thumb src={it.out?.url ?? it.preview?.url} size={28} />
                    <span className="file-opt-name" title={it.name}>{it.name}</span>
                    <Status s={it.status} />
                  </button>
                  <IconButton label={t('Remove {name}', { name: it.name })} onClick={() => onRemove(it.id)}>×</IconButton>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="stage-acts">
          {aside}
          <label className="ico add-ico" title={t('Add more files')} aria-label={t('Add more files')}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            <input type="file" multiple accept={acceptAttr()} onChange={(e) => { onAdd([...(e.target.files ?? [])]); e.target.value = '' }} />
          </label>
          {sel && <IconButton label={t('Remove {name}', { name: sel.name })} onClick={() => onRemove(sel.id)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></IconButton>}
        </div>
      </div>
      {extra}
    </div>
  )
}
