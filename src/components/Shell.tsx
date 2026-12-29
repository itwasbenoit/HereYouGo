import { useSyncExternalStore, type ReactNode } from 'react'
import { netStats, subscribeNet } from '../lib/netmeter.ts'

/** Live proof that nothing is being sent. The CSP enforces it; this makes it visible. */
export function TrustBadge() {
  const s = useSyncExternalStore(subscribeNet, netStats)
  return (
    <span className="trust tnum" title="Bytes this page has sent to any server. Your files are processed on your device.">
      {s.uploadedBytes === 0 ? '0 bytes uploaded' : `${s.uploadedBytes} bytes sent`}
    </span>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="page">
          <a className="brand" href="/">
            <img src="/favicon.svg" alt="" />
            HereYouGo
          </a>
          <TrustBadge />
        </div>
      </header>
      <main className="page">{children}</main>
      <footer className="footer">
        <div className="page">Files are converted on your device and never uploaded. Free, no accounts, no watermarks.</div>
      </footer>
    </>
  )
}
