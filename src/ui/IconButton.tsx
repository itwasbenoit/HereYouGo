import type { ReactNode } from 'react'

/** A quiet round icon button. `label` is both the tooltip and the accessible name. */
export function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="ico" title={label} aria-label={label} onClick={onClick}>{children}</button>
}
