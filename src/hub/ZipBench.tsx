import { useState } from 'react'
import { download, formatBytes } from '../lib/files.ts'
import { ArchiveError, makeZip } from '../tools/archive/engine.ts'
import { zipName } from '../tools/archive/entries.ts'
import { IconButton, Segmented, SizeChange } from '../ui/index.ts'
import { StageFrame } from '../ui/Stage.tsx'
import { BenchCrumb } from './BenchCrumb.tsx'
import { DownloadBar, dl } from './DownloadBar.tsx'
import { Panel, Step } from './Panel.tsx'
import { t } from '../i18n/index.ts'

export interface ZipSource { id: string; file: File }

/** Make a ZIP from any files. Already-packed files (photos, videos, PDFs) are stored as they are. */
export function ZipBench({ sources, onAdd, onRemove, onBack }: { sources: ZipSource[]; onAdd: (files: File[]) => void; onRemove: (id: string) => void; onBack?: () => void }) {
  const [level, setLevel] = useState<'smaller' | 'fast'>('smaller')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const before = sources.reduce((n, s) => n + s.file.size, 0)
  const fallback = zipName(sources.length === 1 ? [sources[0].file.name] : [])
  const outName = name.trim() ? name.trim().replace(/\.zip$/i, '') + '.zip' : fallback

  const make = async () => {
    setBusy(true); setError('')
    try { download(await makeZip(sources.map((s) => ({ path: s.file.name, blob: s.file })), level), outName) }
    catch (e) { setError(e instanceof ArchiveError ? e.message : t('We could not make the ZIP. Try fewer files.')) }
    setBusy(false)
  }

  return (
    <main className="bench">
      <BenchCrumb onBack={onBack} />
      <div className="bench-grid">
        <div className="stage-col">
          <StageFrame label={t('Files for your ZIP')} top={
            <div className="stage-top"><div className="stage-id"><div className="stage-text"><h2>{t('{n, plural, one {# file} other {# files}} for your ZIP', { n: sources.length })}</h2></div>
              <div className="stage-acts"><label className="ico add-ico" title={t('Add more files')} aria-label={t('Add more files')}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                <input type="file" multiple onChange={(e) => { onAdd([...(e.target.files ?? [])]); e.target.value = '' }} />
              </label></div></div></div>
          }>
            <div className="arc"><div className="arc-list" role="list" aria-label={t('Files in your ZIP')}>
              {sources.map((s) => (
                <div key={s.id} className="arc-row" role="listitem">
                  <span className="arc-name" title={s.file.name}>{s.file.name}</span>
                  <span className="arc-size tnum">{formatBytes(s.file.size)}</span>
                  <IconButton label={t('Remove {name}', { name: s.file.name })} onClick={() => onRemove(s.id)}>×</IconButton>
                </div>
              ))}
            </div></div>
          </StageFrame>
          <DownloadBar
            summary={busy ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{t('Making your ZIP…')}</span> : <SizeChange before={before} />}
            label={dl('Download ZIP')} disabled={busy || !sources.length} onClick={() => void make()}
            note={error ? <p className="warn-note" role="alert">{error}</p> : undefined}
          />
        </div>
        <Panel>
          <Step title={t('Size')}>
            <div className="adj roomy">
              <Segmented label={t('Size')} value={level} onChange={setLevel} options={[{ value: 'smaller', label: t('Smaller') }, { value: 'fast', label: t('Faster') }]} />
              <p className="arc-hint">{level === 'smaller' ? t('Documents and text shrink. Photos, videos and PDFs are already packed, so they are stored as they are.') : t('Nothing is squeezed. Quickest, and the ZIP is about as big as the files.')}</p>
            </div>
          </Step>
          <Step title={t('Name')}>
            <div className="adj"><input className="arc-find" type="text" value={name} placeholder={fallback} aria-label={t('ZIP file name')} onChange={(e) => setName(e.target.value)} /></div>
          </Step>
        </Panel>
      </div>
    </main>
  )
}
