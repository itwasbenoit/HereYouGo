import { useEffect, useState } from 'react'
import { DropArea } from './DropArea.tsx'
import { DONATE_URL } from '../lib/support.ts'
import { t, localeTag } from '../i18n/index.ts'

const today = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())

/** The receipt: the promises as plain lines, with the one that can be measured shown live. */
function Receipt() {
  const rows: [string, string, string][] = [
    [t('Uploads'), t('Your files never leave your device'), t('None')],
    [t('Account needed'), t('No sign-up, no email'), t('No')],
    [t('Files to convert'), t('As many as you like'), t('Unlimited')],
    [t('Watermarks'), t('Your files stay clean'), t('None')],
    [t('Ads and tracking'), t('Not here'), t('None')],
  ]
  return (
    <aside className="rcpt-slot" aria-label={t('What this page promises')}>
      <div className="slot" aria-hidden="true" />
      <div className="rcpt-clip">
        <div className="rcpt-shadow">
          <div className="rcpt">
            <h2>{t('HereYouGo')}</h2>
            <p className="rcpt-date">{t('Your receipt for {date}', { date: today })}</p>
            <dl>
              {rows.map(([k, note, v]) => (
                <div key={k} className="ln">
                  <dt>{k}<small>{note}</small></dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="rcpt-tot"><span>{t('You pay')}</span><b>{t('Free§price')}</b></p>
            <p className="rcpt-tip">{t('Free, no ads. If it helped, a coffee says thanks.')}</p>
            <a className="rcpt-coffee" href={DONATE_URL} target="_blank" rel="noopener noreferrer">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 8h1a4 4 0 0 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" /><path d="M7 2v2M11 2v2M15 2v2" /></svg>
              {t('Buy me a coffee')}
            </a>
          </div>
        </div>
      </div>
    </aside>
  )
}

/** Real jobs people arrive with. Each one is a question; "Here you go." is the answer to all of them. Keep them short (two lines at most) and true to what we can do. */
const ASKS = [
  t("That HEIC your email won't take?"),
  t("A PDF that's far too big?"),
  t("That WebP nothing will open?"),
  t('A video that should be a GIF?'),
  t("A RAR you can't open?"),
  t('Ten photos that should be one PDF?'),
  t('A video you only need the sound from?'),
  t("A photo that's too heavy to send?"),
  t('That AVIF your form rejects?'),
  t('Two PDFs that should be one?'),
]

/** The headline: a question that changes every few seconds, and the answer that does not. Still when motion is reduced. */
function Headline() {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => { if (!document.hidden) setI((n) => (n + 1) % ASKS.length) }, 3600)
    return () => clearInterval(timer)
  }, [])
  return (
    <h1>
      <span className="sr-only">{t('Got a file that will not open or fit? Here you go.')}</span>
      <span className="q" aria-hidden="true">
        {ASKS.map((a, n) => <span key={n} className={n === i ? 'on' : undefined}>{a}</span>)}
      </span>
      <span className="a" aria-hidden="true">{t('Here you go.')}</span>
    </h1>
  )
}

/** The top of the home page: the motto, the drop area and the receipt. */
export function HomeHero({ onFiles }: { onFiles: (f: File[]) => void }) {
  return (
    <section className="hh" aria-label={t('Drop your files')}>
      <div className="hh-text">
        <Headline />
        <p className="hh-lead">{t('Drop photos, PDFs, video, sound or ZIP files on this page. The work happens right here in your browser, so your files never leave your device.')}</p>
        <DropArea home chips title={t('Drop anything')} sub={t('or choose files from your device')} onFiles={onFiles} />
      </div>
      <Receipt />
    </section>
  )
}

const STEPS = [
  [t('Drop'), t('Drop files anywhere on the page, or choose them. Photos, PDFs, video, sound, ZIPs. We work out what each one is.')],
  [t('Choose'), t('The best format is already picked for you. Change it, make the file smaller, or join several into one.')],
  [t('Take it'), t('Download the result. It is made on your phone or computer, so it is ready in seconds. Nothing is sent anywhere.')],
]

export function HowItWorks() {
  return (
    <section className="how" id="how" aria-labelledby="how-h">
      <div className="how-paper">
        <h2 id="how-h">{t('How it works')}</h2>
        <ol>
          {STEPS.map(([t, p], i) => <li key={t}><span className="how-n" aria-hidden="true">{i + 1}</span><h3>{t}</h3><p>{p}</p></li>)}
        </ol>
        <p className="how-thx">{t('Here you go.')}</p>
      </div>
    </section>
  )
}
