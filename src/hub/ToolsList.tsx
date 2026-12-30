import { DONATE_URL } from '../lib/support.ts'
import { GROUPS, groupName, TOOLS, toolName, type ToolGroup } from '../tools/registry.ts'
import { t as i18n } from '../i18n/index.ts'

/** The tools worth naming, as plain links. Search-only variants (JPG to PNG, Unzip…) have their own pages but are covered by a tool here. */
export function ToolsList() {
  const listed = TOOLS.filter((t) => t.status === 'live' && t.list !== false)
  const groups = (Object.keys(GROUPS) as ToolGroup[]).filter((g) => listed.some((t) => t.group === g))
  const soon = TOOLS.filter((t) => t.status === 'soon')
  return (
    <footer className="tools" id="tools" aria-labelledby="tools-h">
      <h2 id="tools-h">{i18n('All tools')}</h2>
      <div className="tools-cols">
        {groups.map((g) => (
          <div key={g} className="tools-col">
            <h3>{groupName(g)}</h3>
            <ul>{listed.filter((t) => t.group === g).map((t) => <li key={t.slug}><a href={`/${t.slug}/`}>{t.list ? i18n(t.list) : toolName(t)}</a></li>)}</ul>
          </div>
        ))}
      </div>
      {soon.length > 0 && <p className="soon-line">{i18n('Coming soon: {tools}', { tools: soon.map((x) => toolName(x)).join(', ') })}</p>}
      <p className="soon-line">{i18n('Free, no ads, no tracking.')} <a href={DONATE_URL} target="_blank" rel="noopener noreferrer">{i18n('Buy me a coffee')}</a> {i18n('if it helped.')}</p>
    </footer>
  )
}
