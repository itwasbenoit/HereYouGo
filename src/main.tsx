import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.tsx'
import { installNetMeter } from './lib/netmeter.ts'

installNetMeter()
createRoot(document.getElementById('root')!).render(<App />)
