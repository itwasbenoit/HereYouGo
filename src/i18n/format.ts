// A small message formatter for the ICU subset we use:  {name}  and  {n, plural, one {# file} other {# files}}.
// `#` inside a plural branch is the number, formatted for the language. Pure; the locale is passed in.
export type Vars = Record<string, string | number>

/** Find the index of the `}` that closes the `{` at `open`. */
function close(s: string, open: number): number {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++
    else if (s[i] === '}' && --depth === 0) return i
  }
  return s.length - 1
}

function branches(body: string): Record<string, string> {
  const out: Record<string, string> = {}
  let i = 0
  while (i < body.length) {
    const open = body.indexOf('{', i)
    if (open < 0) break
    const key = body.slice(i, open).trim()
    const end = close(body, open)
    out[key] = body.slice(open + 1, end)
    i = end + 1
  }
  return out
}

export function format(msg: string, vars: Vars | undefined, tag: string): string {
  if (!vars || !msg.includes('{')) return msg
  let out = ''
  let i = 0
  while (i < msg.length) {
    const open = msg.indexOf('{', i)
    if (open < 0) { out += msg.slice(i); break }
    out += msg.slice(i, open)
    const end = close(msg, open)
    const inner = msg.slice(open + 1, end)
    const comma = inner.indexOf(',')
    if (comma < 0) {
      out += inner.trim() in vars ? String(vars[inner.trim()]) : `{${inner}}`
    } else {
      const name = inner.slice(0, comma).trim()
      const rest = inner.slice(comma + 1).trimStart()
      const kind = rest.slice(0, rest.indexOf(',')).trim()
      const n = Number(vars[name])
      if (kind === 'plural') {
        const b = branches(rest.slice(rest.indexOf(',') + 1))
        const pick = b[`=${n}`] ?? b[new Intl.PluralRules(tag).select(n)] ?? b.other ?? ''
        out += format(pick.replace(/#/g, new Intl.NumberFormat(tag).format(n)), vars, tag)
      } else out += `{${inner}}`
    }
    i = end + 1
  }
  return out
}

/** The names a message needs (`{name}`, and the number of a plural), sorted. A translation must need the same ones. */
export function placeholders(msg: string): string[] {
  const out = new Set<string>()
  let i = 0
  while (i < msg.length) {
    const open = msg.indexOf('{', i)
    if (open < 0) break
    const end = close(msg, open)
    const inner = msg.slice(open + 1, end)
    const comma = inner.indexOf(',')
    if (comma < 0) out.add(inner.trim())
    else {
      out.add(inner.slice(0, comma).trim())
      const rest = inner.slice(comma + 1).trimStart()
      if (rest.startsWith('plural')) for (const b of Object.values(branches(rest.slice(rest.indexOf(',') + 1)))) for (const n of placeholders(b)) out.add(n)
    }
    i = end + 1
  }
  return [...out].sort()
}
