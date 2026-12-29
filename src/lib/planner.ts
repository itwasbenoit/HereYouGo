// The planner: what can we offer for what the person dropped, given what THIS browser can do?
// Pure function. Image, PDF and video-to-GIF actions run today; the rest are listed honestly as "soon".
import type { OutputFormat } from '../tools/image-convert/formats.ts'
import type { Level, Target } from '../tools/media/settings.ts'
import { formatName, groupLabel, kindKey, type Kind } from './kinds.ts'
import type { FileMeta } from './metadata.ts'

export interface Capabilities { webpEncode: boolean; /** can this browser decode video frames (WebCodecs)? */ videoDecode: boolean }

export type Tone = 'orange' | 'blue' | 'green' | 'purple' | 'pink' | 'slate' | 'rust' | 'teal'
export type ActionStatus = 'ready' | 'unavailable' | 'soon'

export interface Action {
  id: string
  /** small line on top of the chip: "HEIC to" */
  eyebrow: string
  /** big word on the chip: "JPG" */
  title: string
  headline: string
  detail: string
  status: ActionStatus
  tone: Tone
  recommended?: boolean
  /** set when status is 'ready' and the image engine can run it. 'auto' = the best target for each file */
  to?: OutputFormat | 'auto'
  /** set when the action opens its own workbench instead of converting in place */
  bench?: 'gif' | 'media'
  /** the media bench starts with this format */
  media?: { target: Target; level?: Level }
}

export interface Group {
  id: string
  kind: Kind
  label: string
  /** more than one format in the group, e.g. ['heic','png'] */
  formats: string[]
  fileIds: string[]
  actions: Action[]
}

/** Images of every format share one group, so one choice can cover a mixed drop. */
export const groupId = (k: Kind) => (k.family === 'image' ? 'image' : kindKey(k))

export interface PlanFile { id: string; meta: FileMeta }

const TO_TONE: Record<OutputFormat, Tone> = { jpeg: 'orange', png: 'blue', webp: 'green' }
const TO_NAME: Record<OutputFormat, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP' }

const ABOUT: Record<OutputFormat, { headline: string; detail: string }> = {
  jpeg: { headline: 'Opens everywhere', detail: 'Works on any phone, computer or website' },
  png: { headline: 'Sharpest quality', detail: 'Keeps every detail and see-through areas. Files are bigger' },
  webp: { headline: 'Made for websites', detail: 'Usually smaller than JPG with the same look' },
}

/** The best target for one file. Looks at the actual file, not just its format. */
export function recommendFor(meta: FileMeta, caps: Capabilities): OutputFormat {
  const format = meta.kind.format
  if (format === 'jpeg') return caps.webpEncode ? 'webp' : 'jpeg'
  if (format === 'png') return meta.alpha ? (caps.webpEncode ? 'webp' : 'jpeg') : 'jpeg'
  if (format === 'webp' || format === 'avif' || format === 'gif') return meta.alpha && format !== 'gif' ? 'png' : format === 'gif' ? (meta.animated ? 'png' : 'jpeg') : 'jpeg'
  return 'jpeg' // heic, bmp
}

const sameFormat = (m: FileMeta, to: OutputFormat) => m.kind.family === 'image' && m.kind.format === to

function imageActions(formats: string[], metas: FileMeta[], caps: Capabilities): Action[] {
  const recs = new Set(metas.map((m) => recommendFor(m, caps)))
  const rec: OutputFormat | 'auto' = recs.size === 1 ? [...recs][0] : 'auto'
  const eyebrow = formats.length === 1 ? `${formatName(formats[0])} to` : 'Any image to'
  const actions: Action[] = []
  if (rec === 'auto') {
    actions.push({
      id: 'image:auto', eyebrow: 'Any image to', title: 'Best for each', headline: 'We pick for every file',
      detail: 'Photos become JPG. See-through pictures stay see-through', status: 'ready', tone: 'slate', recommended: true, to: 'auto',
    })
  }
  for (const to of ['jpeg', 'png', 'webp'] as OutputFormat[]) {
    // Same format in and out is real: a smaller file. JPG and WebP lower the quality, PNG uses fewer colours.
    const allSame = metas.every((m) => sameFormat(m, to))
    const unavailable = to === 'webp' && !caps.webpEncode
    actions.push({
      id: `image:${to}`,
      eyebrow: allSame ? 'Same format' : eyebrow,
      title: allSame ? `Smaller ${TO_NAME[to]}` : TO_NAME[to],
      headline: unavailable ? 'Not in this browser' : allSame ? 'Make it smaller' : ABOUT[to].headline,
      detail: unavailable ? "Your browser can't make WebP files. Try Chrome or Firefox" : allSame ? to === 'png' ? 'Stays PNG. Uses fewer colours to save space' : `Stays ${TO_NAME[to]}. Lower the quality to save space` : ABOUT[to].detail,
      status: unavailable ? 'unavailable' : 'ready',
      tone: TO_TONE[to],
      recommended: !unavailable && rec === to,
      to,
    })
  }
  actions.push({
    id: 'image:cutout', eyebrow: 'Any photo', title: 'Cut out', headline: 'Remove the background',
    detail: 'A smart tool that runs on your device. Coming soon', status: 'soon', tone: 'slate',
  })
  return actions
}

const GIF_ABOUT = 'Pick the moment, the size and the quality. Plays everywhere'
const gifAction = (kind: Kind, caps: Capabilities): Action => ({
  id: 'video:gif', eyebrow: `${formatName(kind.format)} to`, title: 'GIF', tone: 'pink', bench: 'gif',
  headline: caps.videoDecode ? 'Short animation' : 'Not in this browser',
  detail: caps.videoDecode ? GIF_ABOUT : "Your browser can't read video files. Try Chrome, Edge or Safari",
  status: caps.videoDecode ? 'ready' : 'unavailable', recommended: caps.videoDecode,
})

const soon = (id: string, eyebrow: string, title: string, headline: string, detail: string, tone: Tone): Action => ({ id, eyebrow, title, headline, detail, status: 'soon', tone })

function videoActions(kind: Kind, caps: Capabilities): Action[] {
  const name = formatName(kind.format)
  const same = kind.format === 'mp4'
  return [
    gifAction(kind, caps),
    {
      id: 'video:mp4', eyebrow: same ? 'Same format' : `${name} to`, title: same ? 'Smaller MP4' : 'MP4', tone: 'blue', bench: 'media', media: { target: 'mp4', level: 'balanced' },
      headline: caps.videoDecode ? (same ? 'Make it smaller' : 'Plays everywhere') : 'Not in this browser',
      detail: caps.videoDecode ? 'Shrink it, trim it or change its size' : "Your browser can't read video files. Try Chrome, Edge or Safari",
      status: caps.videoDecode ? 'ready' : 'unavailable',
    },
    { id: 'video:audio', eyebrow: `${name} to`, title: 'MP3', tone: 'teal', bench: 'media', media: { target: 'mp3', level: 'balanced' }, headline: 'Just the sound', detail: 'Also as M4A or WAV. Trim it if you like', status: 'ready' },
  ]
}

const AUDIO_TONE: Partial<Record<Target, Tone>> = { mp3: 'teal', m4a: 'rust', wav: 'slate' }
function audioActions(kind: Kind): Action[] {
  const name = formatName(kind.format)
  const about: Record<string, [string, string]> = {
    mp3: ['Plays on anything', 'A small file that works everywhere'],
    m4a: ['Apple and most phones', 'Good sound in a small file'],
    wav: ['Untouched sound', 'Not squeezed at all. Files are big'],
  }
  return (['mp3', 'm4a', 'wav'] as Target[]).filter((t) => t !== kind.format).map((t, i) => ({
    id: `audio:${t}`, eyebrow: `${name} to`, title: t.toUpperCase(), tone: AUDIO_TONE[t]!, bench: 'media' as const, media: { target: t, level: t === 'wav' ? 'keep' as const : 'balanced' as const },
    headline: about[t][0], detail: about[t][1], status: 'ready' as const, recommended: i === 0,
  }))
}

function actionsFor(kind: Kind, formats: string[], metas: FileMeta[], caps: Capabilities): Action[] {
  switch (kind.family) {
    case 'image': return imageActions(formats, metas, caps)
    case 'video': return videoActions(kind, caps)
    case 'audio': return audioActions(kind)
    case 'archive': return [soon('archive:open', `${formatName(kind.format)}`, 'Open', 'See what is inside', 'Take out only what you need. Coming soon', 'purple')]
    default: return []
  }
}

/** Group dropped files by what they are and attach the actions each group can take. */
export function planGroups(files: PlanFile[], caps: Capabilities): Group[] {
  const by = new Map<string, PlanFile[]>()
  for (const f of files) {
    const key = groupId(f.meta.kind)
    by.set(key, [...(by.get(key) ?? []), f])
  }
  const order = ['image', 'pdf', 'video', 'audio', 'archive', 'unknown']
  return [...by.entries()]
    .map(([id, fs]) => {
      const formats = [...new Set(fs.map((f) => f.meta.kind.format))]
      const kind = fs[0].meta.kind
      const label = kind.family === 'image' && formats.length > 1 ? `${fs.length} images` : groupLabel(kind, fs.length)
      return { id, kind, label, formats, fileIds: fs.map((f) => f.id), actions: actionsFor(kind, formats, fs.map((f) => f.meta), caps) }
    })
    .sort((a, b) => order.indexOf(a.kind.family) - order.indexOf(b.kind.family))
}

/** Warnings worth showing BEFORE converting, per file, for a chosen target. */
export function warningsFor(meta: FileMeta, _to: OutputFormat): string[] {
  const w: string[] = []
  if (meta.animated) w.push('Only the first picture of the animation is kept')
  if (meta.colorProfile && /p3|display|adobe|prophoto|rec\.?\s?2020/i.test(meta.colorProfile)) w.push('Colours may look a little different')
  return w
}
