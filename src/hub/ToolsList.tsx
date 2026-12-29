import { DONATE_URL } from '../lib/support.ts'
import { GROUPS, TOOLS, type ToolGroup } from '../tools/registry.ts'

/** The tools worth naming, as plain links. Search-only variants (JPG to PNG, Unzip…) have their own pages but are covered by a tool here. */
export function ToolsList() {
  const listed = TOOLS.filter((t) => t.status === 'live' && t.list !== false)
  const groups = (Object.keys(GROUPS) as ToolGroup[]).filter((g) => listed.some((t) => t.group === g))
  const soon = TOOLS.filter((t) => t.status === 'soon')
  return (
    <footer className="tools" id="tools" aria-labelledby="tools-h">
      <h2 id="tools-h">All tools</h2>
      <div className="tools-cols">
        {groups.map((g) => (
          <div key={g} className="tools-col">
            <h3>{GROUPS[g]}</h3>
            <ul>{listed.filter((t) => t.group === g).map((t) => <li key={t.slug}><a href={`/${t.slug}/`}>{t.list || t.h1}</a></li>)}</ul>
          </div>
        ))}
      </div>
      {soon.length > 0 && <p className="soon-line">Coming soon: {soon.map((t) => t.h1).join(', ')}</p>}
      <p className="soon-line">Free, no ads, no tracking. <a href={DONATE_URL} target="_blank" rel="noopener noreferrer">Buy me a coffee</a> if it helped.</p>
    </footer>
  )
}
