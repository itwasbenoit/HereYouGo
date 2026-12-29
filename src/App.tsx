import { lazy, Suspense } from 'react'
import { Shell } from './components/Shell.tsx'
import { findTool, GROUPS, TOOLS, type Engine, type ToolDef, type ToolGroup } from './tools/registry.ts'

// One lazy chunk per engine: the home page never downloads a converter.
const ENGINES: Record<Engine, React.LazyExoticComponent<React.ComponentType<{ tool: ToolDef }>>> = {
  'image-convert': lazy(() => import('./tools/image-convert/ImageConvertTool.tsx').then((m) => ({ default: m.ImageConvertTool }))),
}

function ToolPage({ tool }: { tool: ToolDef }) {
  const Engine = ENGINES[tool.engine!]
  const siblings = TOOLS.filter((t) => t.status === 'live' && t.group === tool.group && t.slug !== tool.slug)
  return (
    <div className="measure stack">
      <div className="hero" style={{ paddingBottom: 0 }}>
        <h1>{tool.h1}</h1>
        <p>{tool.description}</p>
      </div>
      <Suspense fallback={<p className="muted">Loading…</p>}><Engine tool={tool} /></Suspense>
      <section className="stack-sm">
        <h2>Other converters</h2>
        <div className="cluster">{siblings.map((t) => <a key={t.slug} className="btn sm" href={`/${t.slug}/`}>{t.h1}</a>)}</div>
      </section>
    </div>
  )
}

function Home() {
  const groups = Object.keys(GROUPS) as ToolGroup[]
  return (
    <div className="stack" style={{ gap: 'var(--sp-5)' }}>
      <div className="hero">
        <h1>Convert anything.<br />It never leaves your device.</h1>
        <p>Free file converter that runs entirely in your browser. No uploads, no accounts, no limits, no watermarks.</p>
      </div>
      {groups.map((g) => {
        const tools = TOOLS.filter((t) => t.group === g)
        return (
          <section key={g} className="stack-sm">
            <h2>{GROUPS[g]}</h2>
            <div className="grid">
              {tools.map((t) =>
                t.status === 'live' ? (
                  <a key={t.slug} className="tile" href={`/${t.slug}/`}>{t.h1}</a>
                ) : (
                  <div key={t.slug} className="tile soon">{t.h1}<span className="chip">soon</span></div>
                ),
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export default function App() {
  const tool = findTool(location.pathname)
  return <Shell>{tool ? <ToolPage tool={tool} /> : <Home />}</Shell>
}
