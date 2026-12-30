import { useEffect, useState } from 'react'
import { probeEncoders, type Encoders } from '../tools/media/convert.ts'
import { TARGETS, type Target } from '../tools/media/settings.ts'
import { formatTone, Segmented, type SegOption } from '../ui/index.ts'
import { t } from '../i18n/index.ts'

export type Pick = Target | 'gif'
let asked: Promise<Encoders> | undefined

/** The end of the panel for any video or sound: what it becomes. One row of pills, one line about the one that is on. */
export function MediaFormat({ value, hasPicture, gifOk, audioCodec, onPick }: {
  /** nothing is on until one is picked */ value?: Pick; hasPicture: boolean; /** this browser can read video frames (GIF needs it) */ gifOk: boolean; audioCodec?: string | null; onPick: (to: Pick) => void
}) {
  const [enc, setEnc] = useState<Encoders>()
  useEffect(() => { asked ??= probeEncoders(); void asked.then(setEnc) }, [])
  const no = (p: Pick): string | undefined => {
    if (!enc) return undefined
    if (p === 'mp4' && !enc.avc) return t("This browser can't make MP4 video")
    if (p === 'webm' && !enc.vp9) return t("This browser can't make WebM video")
    if (p === 'm4a' && !enc.aac && audioCodec !== 'aac') return t("This browser can't make M4A sound")
    if (p === 'gif' && !gifOk) return t("This browser can't read video files")
    return undefined
  }
  const opts = (list: Pick[]): SegOption<Pick>[] => list.map((t) => ({ value: t, label: t === 'gif' ? 'GIF' : TARGETS[t].label, tone: formatTone(t), disabled: !!no(t), title: no(t) }))
  const isSound = !!value && value !== 'gif' && !TARGETS[value].video
  // grouped by what you get: a picture that moves, or just the sound. Only one pill is on across both rows.
  return (
    <div className="fld fmt-groups">
      {hasPicture && (
        <div className="fmt-group"><span className="row-label">{t('Video')}</span>
          <Segmented label={t('Video format')} options={opts(['mp4', 'webm', 'gif'])} value={isSound ? undefined : value} onChange={onPick} /></div>
      )}
      <div className="fmt-group"><span className="row-label">{hasPicture ? t('Sound only') : t('Sound')}</span>
        <Segmented label={t('Sound format')} options={opts(['mp3', 'm4a', 'wav'])} value={isSound ? value : undefined} onChange={onPick} /></div>
    </div>
  )
}
