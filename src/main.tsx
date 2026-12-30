import { createRoot } from 'react-dom/client'
import './styles/index.css'
import { installNetMeter } from './lib/netmeter.ts'
import { initLocale } from './i18n/load.ts'

installNetMeter()
// The page's language is settled before any screen is loaded, so every label is made in it (no flash of English).
void initLocale().then(async () => {
  const { default: App } = await import('./App.tsx')
  createRoot(document.getElementById('root')!).render(<App />)
})
