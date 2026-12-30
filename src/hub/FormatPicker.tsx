import type { Action, Combine, Group } from '../lib/planner.ts'
import { formatTone, Segmented, type SegOption } from '../ui/index.ts'

type Choice = 'jpeg' | 'png' | 'webp' | 'svg' | 'auto'
/** What is picked: one file per picture (a format), or all of them in one file (pdf, gif). */
export type Pick = { to: Choice } | { combine: Combine }

const key = (p: Pick) => ('combine' in p ? p.combine : p.to)
const asPick = (a: Action): Pick => (a.combine ? { combine: a.combine } : { to: a.to as Choice })

/**
 * The format, grouped by what you get (the same pattern as video and sound): one file per picture, or all the pictures in
 * one file. Only one pill is on across both rows, with a single line about it.
 */
export function FormatPicker({ group, value, onPick }: { group: Group; value?: Pick; onPick: (p: Pick) => void }) {
  const one = group.fileIds.length === 1 // one picture: "each" and "all in one" would only confuse
  const acts = group.actions.filter((a) => a.to || a.combine)
  const option = (a: Action): SegOption<string> => ({
    value: key(asPick(a)), label: a.to === 'auto' ? 'Best for each' : a.title.replace(/^Smaller /, ''),
    tone: a.to === 'auto' ? undefined : formatTone(a.combine ?? a.to!),
    disabled: a.status !== 'ready', title: a.status !== 'ready' ? a.why : undefined, badge: a.recommended && a.to !== 'auto' ? 'Best' : undefined,
  })
  const on = value && acts.find((a) => key(asPick(a)) === key(value))
  const row = (label: string, list: Action[]) => list.length > 0 && (
    <div className="fmt-group"><span className="row-label">{label}</span>
      <Segmented label={label} options={list.map(option)} value={on && list.includes(on) ? key(asPick(on)) : undefined}
        onChange={(k) => { const a = list.find((x) => key(asPick(x)) === k); if (a) onPick(asPick(a)) }} /></div>
  )
  return (
    <div className="fld fmt-groups">
      {row(one ? 'Image' : 'Each picture', acts.filter((a) => a.to))}
      {row(one ? 'Or make a' : 'All in one file', acts.filter((a) => a.combine))}
    </div>
  )
}
