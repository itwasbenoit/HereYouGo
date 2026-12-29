import { GROUPS, TOOLS } from '../tools/registry.ts'

export function ToolsList() {
  return (
    <section className="tools" aria-label="Everything we can do">
      <h2>Or pick a tool</h2>
      {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => {
        const list = TOOLS.filter((t) => t.group === g)
        return (
          <div key={g} id={g} className="tools-grp">
            <h3>{GROUPS[g]}</h3>
            <ul>{list.map((t) => <li key={t.slug}>{t.status === 'live' ? <a href={`/${t.slug}/`}>{t.h1}</a> : <span className="soon">{t.h1} <i>soon</i></span>}</li>)}</ul>
          </div>
        )
      })}
    </section>
  )
}
