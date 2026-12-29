// The two ends of a range slider. Pure, so the rules are tested.
export interface Range { start: number; end: number }
export interface Limits { min: number; max: number; /** closest the ends may get */ minSpan: number; /** farthest apart they may get */ maxSpan: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number, step: number) => Math.round(v / step) * step

/**
 * Move one end to `to`. The ends never cross, stay inside the bounds and keep their distance between minSpan and maxSpan.
 * Pulling an end farther than maxSpan drags the other end along (the span stays), so a long drag is never refused.
 */
export function moveEnd(r: Range, which: 'start' | 'end', to: number, l: Limits, step = 0.1): Range {
  const v = round(clamp(to, l.min, l.max), step)
  if (which === 'start') {
    const start = Math.min(v, r.end - l.minSpan)
    const end = Math.min(l.max, start + l.maxSpan) < r.end ? Math.min(l.max, start + l.maxSpan) : r.end
    return fix({ start: Math.max(l.min, start), end }, l, step)
  }
  const end = Math.max(v, r.start + l.minSpan)
  const start = end - r.start > l.maxSpan ? end - l.maxSpan : r.start
  return fix({ start, end: Math.min(l.max, end) }, l, step)
}

/** Shift both ends together, keeping the distance. */
export function moveBoth(r: Range, by: number, l: Limits, step = 0.1): Range {
  const span = r.end - r.start
  const start = clamp(round(r.start + by, step), l.min, l.max - span)
  return { start, end: start + span }
}

function fix(r: Range, l: Limits, step: number): Range {
  const start = clamp(round(r.start, step), l.min, l.max), end = clamp(round(r.end, step), l.min, l.max)
  return end - start < l.minSpan - 1e-9 ? { start: Math.max(l.min, end - l.minSpan), end: Math.max(end, l.min + l.minSpan) } : { start, end }
}
