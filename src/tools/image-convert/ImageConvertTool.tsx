import { useEffect, useMemo, useRef, useState } from 'react'
import { DropZone } from '../../components/DropZone.tsx'
import { download, formatBytes, zipFiles } from '../../lib/files.ts'
import type { ToolDef } from '../registry.ts'
import type { ConvertOptions } from './convert.ts'
import { FORMATS, OUTPUTS, outputName, type OutputFormat } from './formats.ts'
import { ConvertPool } from './runner.ts'

interface Item {
  id: number
  file: File
  status: 'working' | 'done' | 'error'
  out?: { blob: Blob; url: string; name: string; decoder: 'native' | 'wasm'; w: number; h: number }
  error?: string
}

const SIZES = [{ v: 0, l: 'Original size' }, { v: 4096, l: 'Max 4096 px' }, { v: 2048, l: 'Max 2048 px' }, { v: 1280, l: 'Max 1280 px' }]
let seq = 0

export function ImageConvertTool({ tool }: { tool: ToolDef }) {
  const pool = useRef<ConvertPool>(null as unknown as ConvertPool)
  pool.current ??= new ConvertPool()

  const [to, setTo] = useState<OutputFormat>(tool.to ?? 'jpeg')
  const [quality, setQuality] = useState(0.92)
  const [maxEdge, setMaxEdge] = useState(0)
  const [background, setBackground] = useState('#ffffff')
  const [items, setItems] = useState<Item[]>([])
  const urls = useRef(new Set<string>())

  useEffect(() => { const u = urls.current; return () => u.forEach((x) => URL.revokeObjectURL(x)) }, [])

  const options: ConvertOptions = { to, quality, background, maxEdge }
  const accept = useMemo(
    () => (tool.from ?? []).flatMap((f) => [FORMATS[f].mime, `.${FORMATS[f].ext}`, ...(f === 'heic' ? ['.heif', 'image/heif'] : []), ...(f === 'jpeg' ? ['.jpeg'] : [])]).join(','),
    [tool],
  )

  function convert(file: File, id: number) {
    setItems((xs) => xs.map((x) => (x.id === id ? { id, file, status: 'working' } : x)))
    pool.current.run(file, options).then(
      (r) => {
        const url = URL.createObjectURL(r.blob)
        urls.current.add(url)
        setItems((xs) => xs.map((x) => (x.id === id ? { id, file, status: 'done', out: { blob: r.blob, url, name: outputName(file.name, to), decoder: r.decoder, w: r.width, h: r.height } } : x)))
      },
      (e: Error) => setItems((xs) => xs.map((x) => (x.id === id ? { id, file, status: 'error', error: e.message } : x))),
    )
  }

  function add(files: File[]) {
    const fresh = files.map((file) => ({ id: ++seq, file, status: 'working' as const }))
    setItems((xs) => [...xs, ...fresh])
    fresh.forEach((it) => convert(it.file, it.id))
  }

  const done = items.filter((i) => i.status === 'done')
  const working = items.filter((i) => i.status === 'working').length
  const usedWasm = done.some((i) => i.out?.decoder === 'wasm')

  async function downloadAll() {
    download(await zipFiles(done.map((i) => ({ name: i.out!.name, blob: i.out!.blob }))), 'hereyougo-images.zip')
  }

  return (
    <div className="stack">
      <DropZone accept={accept} onFiles={add} label={tool.from?.length === 1 ? `Choose ${FORMATS[tool.from[0]].label} files` : 'Choose images'} />

      <div className="card opts">
        {!tool.to && (
          <label className="field">Convert to
            <select value={to} onChange={(e) => setTo(e.target.value as OutputFormat)}>
              {OUTPUTS.map((o) => <option key={o} value={o}>{FORMATS[o].label}</option>)}
            </select>
          </label>
        )}
        {to !== 'png' && (
          <label className="field">Quality: <span className="tnum">{Math.round(quality * 100)}%</span>
            <input type="range" min={0.4} max={1} step={0.01} value={quality} onChange={(e) => setQuality(+e.target.value)} />
          </label>
        )}
        <label className="field">Size
          <select value={maxEdge} onChange={(e) => setMaxEdge(+e.target.value)}>
            {SIZES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
          </select>
        </label>
        {to === 'jpeg' && (
          <label className="field">Background (JPG has no transparency)
            <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} />
          </label>
        )}
      </div>

      {tool.note && <p className="notice">{tool.note}</p>}

      {items.length > 0 && (
        <div className="stack-sm">
          <div className="split">
            <span className="muted tnum" aria-live="polite">{working ? `Converting… ${done.length}/${items.length}` : `${done.length} of ${items.length} converted`}</span>
            <span className="cluster">
              <button className="btn sm" onClick={() => items.forEach((i) => convert(i.file, i.id))}>Convert again</button>
              <button className="btn sm" onClick={() => { setItems([]) }}>Clear</button>
              {done.length > 1 && <button className="btn primary sm" onClick={downloadAll}>Download all (.zip)</button>}
            </span>
          </div>
          <div className="rows">
            {items.map((i) => (
              <div className="row" key={i.id}>
                {i.out ? <img className="thumb" src={i.out.url} alt="" /> : <div className="thumb" />}
                <div style={{ minWidth: 0 }}>
                  <div className="name">{i.out?.name ?? i.file.name}</div>
                  <div className={`meta tnum${i.status === 'error' ? ' err' : ''}`}>
                    {i.status === 'working' && 'Converting…'}
                    {i.status === 'error' && i.error}
                    {i.out && `${formatBytes(i.file.size)} → ${formatBytes(i.out.blob.size)} · ${i.out.w}×${i.out.h}${i.out.decoder === 'wasm' ? ' · WASM decoder' : ''}`}
                  </div>
                </div>
                {i.out && <button className="btn sm primary" onClick={() => download(i.out!.blob, i.out!.name)}>Download</button>}
              </div>
            ))}
          </div>
          {usedWasm && <p className="muted" style={{ fontSize: '.85rem' }}>This browser can't read HEIC itself, so a small decoder was loaded from this site. Still no upload.</p>}
        </div>
      )}
    </div>
  )
}
