export interface Fact { label: string; value: string }

/** Small facts about a file, as quiet label and value pairs that wrap. Renders nothing when there are none. */
export function Facts({ items, label }: { items: Fact[]; label: string }) {
  if (!items.length) return null
  return (
    <dl className="fact-list" aria-label={label}>
      {items.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
    </dl>
  )
}
