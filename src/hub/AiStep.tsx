// Remove or blur the background, as one more step of the photo workbench. It runs first; crop, size and format then
// work on the result exactly as they do on any picture. (Making a picture bigger is the Size slider past "Original".)
import type { ReactNode } from 'react'
import { Segmented } from '../ui/index.ts'
import type { Background } from '../tools/ai/settings.ts'
import { Step } from './Panel.tsx'
import { t } from '../i18n/index.ts'

export function AiStep({ value, onChange, note, fill }: {
  value: Background; onChange: (b: Background) => void
  /** what could not be done exactly as asked, for the picture on screen */
  note?: string
  /** the colour behind see-through areas, when the file cannot be see-through */
  fill?: ReactNode
}) {
  return (
    <Step title={t('Background')} defaultOpen={value !== 'keep' || !!fill}>
      <div className="adj roomy">
        <Segmented label={t('Background')} options={[
          { value: 'keep' as Background, label: t('Keep') }, { value: 'remove' as Background, label: t('Remove') }, { value: 'blur' as Background, label: t('Blur') },
        ]} value={value} onChange={onChange} />
        {fill}
        {note && <p className="warn-note">{note}</p>}
      </div>
    </Step>
  )
}
