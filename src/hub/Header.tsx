import { GROUPS } from '../tools/registry.ts'
import { PrivacyPill } from './Privacy.tsx'

/** The logo, the sections and the privacy pill: the same on every screen. */
export function Header() {
  return (
    <header className="top">
      <a className="logo" href="/"><span className="mark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 5v18m-7-7 7 7 7-7" /><path d="M6 25v6a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-6" /></svg></span>HereYouGo</a>
      <nav aria-label="Sections">
        <a className="on" href="/" aria-current="page">Drop</a>
        {Object.entries(GROUPS).map(([k, label]) => <a key={k} href={`/#${k}`}>{label}</a>)}
      </nav>
      <PrivacyPill />
    </header>
  )
}
