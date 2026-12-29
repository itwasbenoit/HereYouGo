import { GROUPS, TOOLS, type ToolGroup } from '../tools/registry.ts'

/** Every tool, as plain links: the way to a tool you already know the name of. */
export function ToolsList() {
  const groups = (Object.keys(GROUPS) as ToolGroup[]).filter((g) => TOOLS.some((t) => t.group === g && t.status === 'live'))
  const soon = TOOLS.filter((t) => t.status === 'soon')
  return (
    <footer className="tools" id="tools" aria-labelledby="tools-h">
      <h2 id="tools-h">All tools</h2>
      <div className="tools-cols">
        {groups.map((g) => (
          <div key={g} className="tools-col">
            <h3>{GROUPS[g]}</h3>
            <ul>{TOOLS.filter((t) => t.group === g && t.status === 'live').map((t) => <li key={t.slug}><a href={`/${t.slug}/`}>{t.h1}</a></li>)}</ul>
          </div>
        ))}
      </div>
      {soon.length > 0 && <p className="soon-line">Coming soon: {soon.map((t) => t.h1).join(', ')}</p>}
    </footer>
  )
}
