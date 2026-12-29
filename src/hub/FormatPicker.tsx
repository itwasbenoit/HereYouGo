import type { Action, Group } from '../lib/planner.ts'
import { formatTone, Segmented, type SegOption } from '../ui/index.ts'

type Choice = 'jpeg' | 'png' | 'webp' | 'auto'

/** The format, as one slim row of pills with a single line about the one that is on. */
export function FormatPicker({ group, value, onPick }: { group: Group; value?: Choice; onPick: (to: Choice) => void }) {
  const acts = group.actions.filter((a): a is Action & { to: Choice } => !!a.to)
  const options: SegOption<Choice>[] = acts.map((a) => ({
    value: a.to, label: a.to === 'auto' ? 'Best for each' : a.title.replace(/^Smaller /, ''),
    tone: a.to === 'auto' ? undefined : formatTone(a.to),
    disabled: a.status !== 'ready', title: a.status !== 'ready' ? a.detail : undefined, badge: a.recommended && a.to !== 'auto' ? 'Best' : undefined,
  }))
  const on = acts.find((a) => a.to === value)
  return (
    <div className="fld">
      <Segmented label="Format" options={options} value={value} onChange={onPick} />
      {on && <small>{on.headline}</small>}
    </div>
  )
}
