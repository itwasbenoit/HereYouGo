import type { StageItem } from './Stage.tsx'
import { FormatPill, IconButton, SizeChange, Thumb } from '../ui/index.ts'
import { formatBytes } from '../lib/files.ts'

/** Every file you brought, to switch between, add to or remove. One row each. */
export function FileList({ items, selected, onSelect, onRemove }: { items: StageItem[]; selected: string; onSelect: (id: string) => void; onRemove: (id: string) => void }) {
  return (
    <ul className="files" aria-label="Your files">
      {items.map((it) => {
        const on = it.id === selected
        const url = it.out?.url ?? it.preview?.url
        return (
          <li key={it.id} className={on ? 'on' : ''}>
            <button type="button" className="file-main" aria-current={on} onClick={() => onSelect(it.id)}>
              <Thumb src={url} format={it.meta?.kind.format} size={40} />
              <span className="file-text">
                <b title={it.name}>{it.name}</b>
                <small>
                  {it.meta && <FormatPill format={it.meta.kind.format} size="sm" />}
                  {it.out && !it.out.same ? <SizeChange before={it.size} after={it.out.size} showDelta={false} /> : <span className="tnum">{formatBytes(it.size)}{it.note ? ` · ${it.note}` : ''}</span>}
                </small>
              </span>
              <span className={`file-st ${it.status}`} aria-label={it.status === 'done' ? 'Ready' : it.status === 'working' ? 'Converting' : it.status === 'error' ? 'Failed' : ''}>
                {it.status === 'working' ? <span className="spin" aria-hidden="true" /> : it.status === 'done' ? '✓' : it.status === 'error' ? '!' : ''}
              </span>
            </button>
            <IconButton label={`Remove ${it.name}`} onClick={() => onRemove(it.id)}>×</IconButton>
          </li>
        )
      })}
    </ul>
  )
}
