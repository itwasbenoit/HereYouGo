import { formatBytes } from '../lib/files.ts'
import { t } from '../i18n/index.ts'

/** How much smaller (or larger) the new file is, as a small badge. */
export function Delta({ before, after }: { before: number; after: number }) {
  const grew = after > before
  const pct = Math.abs(Math.round((1 - after / Math.max(1, before)) * 100))
  return (
    <span className={`delta ${grew ? 'up' : 'down'}`}>
      <span aria-hidden="true">{grew ? '▲' : '▼'}</span> {pct}%
      <span className="sr-only"> {grew ? t('larger than the original') : t('smaller than the original')}</span>
    </span>
  )
}

/** "350 KB → 57 KB  ▼ 84%". With no `after`, just the one size. */
export function SizeChange({ before, after, showDelta = true }: { before: number; after?: number; showDelta?: boolean }) {
  if (after === undefined) return <span className="size tnum">{formatBytes(before)}</span>
  return (
    <span className="size tnum">
      <span className="was">{formatBytes(before)}</span><span className="arrow" aria-hidden="true">→</span><b>{formatBytes(after)}</b>
      <span className="sr-only"> {t('(was {size})', { size: formatBytes(before) })}</span>
      {showDelta && <Delta before={before} after={after} />}
    </span>
  )
}
