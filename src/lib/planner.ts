// The planner: what can we offer for what the person dropped, given what THIS browser can do?
// Pure function: what to offer for pictures, given what this browser can do.
import type { OutputFormat } from '../tools/image-convert/formats.ts'
import { groupLabel, kindKey, type Kind } from './kinds.ts'
import type { FileMeta } from './metadata.ts'
import { t } from '../i18n/index.ts'

export interface Capabilities { webpEncode: boolean; /** can this browser decode video frames (WebCodecs)? */ videoDecode: boolean }

export type ActionStatus = 'ready' | 'unavailable'
/** Outputs that gather every picture into ONE file. They live next to JPG, PNG and WebP in the Format row. */
export type Combine = 'pdf' | 'gif'

/** One pill in the Format row of the photo workbench. */
export interface Action {
  id: string
  /** what is on the pill: "JPG", "Smaller PNG" */
  title: string
  status: ActionStatus
  /** plain words for why it is not available (only said when it is not) */
  why?: string
  recommended?: boolean
  /** one file per picture. 'auto' = the best target for each file */
  to?: OutputFormat | 'auto'
  /** all the pictures in one file */
  combine?: Combine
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

export const TO_NAME: Record<OutputFormat, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP', svg: 'SVG' }

/** The best target for one file. Looks at the actual file, not just its format. */
export function recommendFor(meta: FileMeta, caps: Capabilities): OutputFormat {
  const format = meta.kind.format
  if (format === 'svg') return 'png' // artwork is usually see-through
  if (format === 'jpeg') return caps.webpEncode ? 'webp' : 'jpeg'
  if (format === 'png') return meta.alpha ? (caps.webpEncode ? 'webp' : 'jpeg') : 'jpeg'
  if (format === 'webp' || format === 'avif' || format === 'gif') return meta.alpha && format !== 'gif' ? 'png' : format === 'gif' ? (meta.animated ? 'png' : 'jpeg') : 'jpeg'
  return 'jpeg' // heic, bmp
}

const sameFormat = (m: FileMeta, to: OutputFormat) => m.kind.family === 'image' && m.kind.format === to

function imageActions(metas: FileMeta[], caps: Capabilities): Action[] {
  const recs = new Set(metas.map((m) => recommendFor(m, caps)))
  const rec: OutputFormat | 'auto' = recs.size === 1 ? [...recs][0] : 'auto'
  const actions: Action[] = []
  if (rec === 'auto') actions.push({ id: 'image:auto', title: t('Best for each'), status: 'ready', recommended: true, to: 'auto' })
  for (const to of ['jpeg', 'png', 'webp', 'svg'] as OutputFormat[]) {
    // Same format in and out is real: a smaller file. JPG and WebP lower the quality, PNG uses fewer colours.
    const allSame = metas.every((m) => sameFormat(m, to))
    const unavailable = to === 'webp' && !caps.webpEncode
    actions.push({
      id: `image:${to}`, title: allSame ? t('Smaller {format}', { format: TO_NAME[to] }) : TO_NAME[to], to,
      status: unavailable ? 'unavailable' : 'ready', why: unavailable ? t("Your browser can't make WebP files. Try Chrome or Firefox") : undefined,
      recommended: !unavailable && rec === to,
    })
  }
  const two = metas.length > 1
  actions.push(
    { id: 'image:pdf', title: 'PDF', status: 'ready', combine: 'pdf' },
    { id: 'image:gif', title: 'GIF', status: two ? 'ready' : 'unavailable', why: two ? undefined : t('A GIF needs two or more pictures'), combine: 'gif' },
  )
  return actions
}

/** Pictures get their Format row from here. Video and sound list their own formats (MediaFormat); PDFs have their own workbench. */
function actionsFor(kind: Kind, metas: FileMeta[], caps: Capabilities): Action[] {
  return kind.family === 'image' ? imageActions(metas, caps) : []
}

/** Group dropped files by what they are and attach the actions each group can take. */
export function planGroups(files: PlanFile[], caps: Capabilities): Group[] {
  const by = new Map<string, PlanFile[]>()
  for (const f of files) {
    const key = groupId(f.meta.kind)
    by.set(key, [...(by.get(key) ?? []), f])
  }
  const order = ['image', 'pdf', 'video', 'audio', 'archive', 'text', 'unknown']
  return [...by.entries()]
    .map(([id, fs]) => {
      const formats = [...new Set(fs.map((f) => f.meta.kind.format))]
      const kind = fs[0].meta.kind
      const label = kind.family === 'image' && formats.length > 1 ? t('{n} images', { n: fs.length }) : groupLabel(kind, fs.length)
      return { id, kind, label, formats, fileIds: fs.map((f) => f.id), actions: actionsFor(kind, fs.map((f) => f.meta), caps) }
    })
    .sort((a, b) => order.indexOf(a.kind.family) - order.indexOf(b.kind.family))
}

/** Warnings worth showing BEFORE converting, per file, for a chosen target. */
export function warningsFor(meta: FileMeta, _to: OutputFormat): string[] {
  const w: string[] = []
  if (meta.animated) w.push(t('Only the first picture of the animation is kept'))
  if (meta.colorProfile && /p3|display|adobe|prophoto|rec\.?\s?2020/i.test(meta.colorProfile)) w.push(t('Colours may look a little different'))
  return w
}
