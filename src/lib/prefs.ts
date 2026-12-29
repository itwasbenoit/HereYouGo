// Small preferences that make the app feel remembered. Nothing about anyone's files lives here.
export interface Prefs { quality: number; maxEdge: number; background: string; /** keep date, camera and location in the new file */ keepMeta?: boolean }
export const DEFAULT_PREFS: Prefs = { quality: 0.92, maxEdge: 0, background: '#ffffff' }
const KEY = 'hereyougo:prefs:v1'

export function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>
    return {
      quality: typeof raw.quality === 'number' && raw.quality >= 0.1 && raw.quality <= 1 ? raw.quality : DEFAULT_PREFS.quality,
      maxEdge: Number.isInteger(raw.maxEdge) && ((raw.maxEdge as number) === 0 || ((raw.maxEdge as number) >= 16 && (raw.maxEdge as number) <= 16000)) ? (raw.maxEdge as number) : DEFAULT_PREFS.maxEdge,
      keepMeta: raw.keepMeta === true,
      background: typeof raw.background === 'string' && /^#[0-9a-f]{6}$/i.test(raw.background) ? raw.background : DEFAULT_PREFS.background,
    }
  } catch { return DEFAULT_PREFS }
}

export function savePrefs(p: Prefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* storage blocked (private mode): fine, just not remembered */ }
}
