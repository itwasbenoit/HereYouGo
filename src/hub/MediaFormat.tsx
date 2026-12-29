import { useEffect, useState } from 'react'
import { probeEncoders, type Encoders } from '../tools/media/convert.ts'
import { TARGETS, type Target } from '../tools/media/settings.ts'
import { formatTone, Segmented, type SegOption } from '../ui/index.ts'

export type Pick = Target | 'gif'
let asked: Promise<Encoders> | undefined

/** The end of the panel for any video or sound: what it becomes. One row of pills, one line about the one that is on. */
export function MediaFormat({ value, hasPicture, gifOk, audioCodec, onPick }: {
  value: Pick; hasPicture: boolean; /** this browser can read video frames (GIF needs it) */ gifOk: boolean; audioCodec?: string | null; onPick: (to: Pick) => void
}) {
  const [enc, setEnc] = useState<Encoders>()
  useEffect(() => { asked ??= probeEncoders(); void asked.then(setEnc) }, [])
  const no = (t: Pick): string | undefined => {
    if (!enc) return undefined
    if (t === 'mp4' && !enc.avc) return "This browser can't make MP4 video"
    if (t === 'webm' && !enc.vp9) return "This browser can't make WebM video"
    if (t === 'm4a' && !enc.aac && audioCodec !== 'aac') return "This browser can't make M4A sound"
    if (t === 'gif' && !gifOk) return "This browser can't read video files"
    return undefined
  }
  const opts = (list: Pick[]): SegOption<Pick>[] => list.map((t) => ({ value: t, label: t === 'gif' ? 'GIF' : TARGETS[t].label, tone: formatTone(t), disabled: !!no(t), title: no(t) }))
  const about = value === 'gif' ? 'A short looping animation' : TARGETS[value].about
  const isSound = value !== 'gif' && !TARGETS[value].video
  // grouped by what you get: a picture that moves, or just the sound. Only one pill is on across both rows.
  return (
    <div className="fld fmt-groups">
      {hasPicture && (
        <div className="fmt-group"><span className="row-label">Video</span>
          <Segmented label="Video format" options={opts(['mp4', 'webm', 'gif'])} value={isSound ? undefined : value} onChange={onPick} /></div>
      )}
      <div className="fmt-group"><span className="row-label">{hasPicture ? 'Sound only' : 'Sound'}</span>
        <Segmented label="Sound format" options={opts(['mp3', 'm4a', 'wav'])} value={isSound ? value : undefined} onChange={onPick} /></div>
      <small>{about}</small>
    </div>
  )
}
