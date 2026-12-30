// A picture on its way into a PDF. The image workers turn it the right way up (EXIF), apply any turn and crop, and
// hand back a JPG (or a PNG when it has see-through parts) that pdf-lib can embed as it is.
import type { ConvertPool } from '../image-convert/runner.ts'
import type { Edit } from '../image-convert/edit.ts'
import type { PageFit, Part } from './ops.ts'
import { t } from '../../i18n/index.ts'

export const PAGE_FITS: { value: PageFit; label: string }[] = [{ value: 'image', label: t('Fit picture') }, { value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }]

export async function pictureForPdf(pool: Pick<ConvertPool, 'run'>, file: File, o: { alpha?: boolean; /** JPG quality, 0..1 */ quality?: number; edit?: Edit } = {}): Promise<Extract<Part, { kind: 'image' }>> {
  const to = o.alpha ? 'png' : 'jpeg'
  const r = await pool.run(file, { to, quality: o.quality ?? 0.92, background: '#ffffff', maxEdge: 0, rotate: o.edit?.rotate, crop: o.edit?.crop })
  return { kind: 'image', bytes: new Uint8Array(await r.blob.arrayBuffer()), format: to }
}
