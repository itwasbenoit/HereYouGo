import { useRef } from 'react'
import { rememberHandle } from './handles.ts'
import { acceptAttr, pickerTypes } from '../tools/image-convert/formats.ts'
import { t } from '../i18n/index.ts'

type Picker = (o: { multiple: boolean; types: ReturnType<typeof pickerTypes> }) => Promise<FileSystemFileHandle[]>
const nativePicker = () => (window as unknown as { showOpenFilePicker?: Picker }).showOpenFilePicker

const TrayIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 5v18m-7-7 7 7 7-7" /><path d="M6 25v6a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-6" />
  </svg>
)
export { TrayIcon }

const LIVE = ['JPG', 'PNG', 'PDF', 'MP4', 'MP3', 'ZIP', 'HEIC', 'GIF', 'MOV', '…']

/** Open the file chooser. Chromium's own picker says "Open"; the <input> fallback is labelled "Upload" by the browser. */
export async function chooseFiles(input: HTMLInputElement | null, onFiles: (f: File[]) => void) {
  const pick = nativePicker()
  if (!pick) return input?.click()
  try {
    const handles = await pick.call(window, { multiple: true, types: pickerTypes() })
    onFiles(await Promise.all(handles.map(async (h) => { const f = await h.getFile(); rememberHandle(f, h); return f })))
  } catch { /* closed without choosing */ }
}

/** The drop target. A big one to start, a slim one once files are in. Clicking it opens the file picker. */
export function DropArea({ big = false, home, chips, title, sub, onFiles, heading }: { big?: boolean; home?: boolean; chips?: boolean; title: string; sub: string; onFiles: (f: File[]) => void; heading?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const Title = heading ? 'h1' : 'div'
  return (
    <div className={`drop${big ? ' big' : ''}${home ? ' home' : ''}`}>
      <label className="drop-hit">
        <span className="sr-only">{t('Choose files from your device')}</span>
        <input ref={input} type="file" multiple accept={acceptAttr()}
          onClick={(e) => { if (nativePicker()) { e.preventDefault(); void chooseFiles(null, onFiles) } }}
          onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
      </label>
      <div className="dropic"><TrayIcon size={big ? 46 : home ? 36 : 34} /></div>
      <div className="drop-text">
        <Title className="drop-title">{title}</Title>
        <p className="drop-sub">{sub}</p>
      </div>
      <span className="btn-ink" aria-hidden="true">{t('Choose files')}</span>
      {(big || chips) && <div className="fmts" aria-hidden="true">{LIVE.map((f) => <span key={f}>{f}</span>)}</div>}
    </div>
  )
}

/** Shown over the whole page while files are being dragged: you can drop anywhere. */
export function DragOverlay({ count }: { count: number }) {
  return (
    <div className="overlay" aria-hidden="true">
      <div className="drop big over">
        <div className="dropic"><TrayIcon size={46} /></div>
        <div className="drop-text">
          <div className="drop-title">{count > 1 ? t('Drop {n} files', { n: count }) : t('Drop your file')}</div>
          <p className="drop-sub">{t('Let go anywhere. Your files stay on your device.')}</p>
        </div>
      </div>
    </div>
  )
}
