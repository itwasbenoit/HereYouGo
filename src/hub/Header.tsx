import { PrivacyPill } from './Privacy.tsx'

/** The logo (home), two ways down the home page (home only), and the privacy pill: the same on every screen. */
export function Header({ home = false }: { home?: boolean }) {
  return (
    <header className="top">
      <a className="logo" href="/" aria-label="HereYouGo, home"><span className="mark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 5v18m-7-7 7 7 7-7" /><path d="M6 25v6a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-6" /></svg></span>HereYouGo</a>
      {home && (
        <nav aria-label="On this site">
          <a href="/#how">How it works</a>
          <a href="/#tools">All tools</a>
        </nav>
      )}
      <PrivacyPill />
    </header>
  )
}
