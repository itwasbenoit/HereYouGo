import type { Group } from '../lib/planner.ts'
import type { ToolDef } from '../tools/registry.ts'
import { MediaFormat } from './MediaFormat.tsx'
import { t } from '../i18n/index.ts'

/** The Format pills for a group that is not pictures: the same rows the video and sound workbench ends with. */
export function GroupFormat({ group, gifOk, onGif, onMedia }: { group: Group; gifOk: boolean; onGif: () => void; onMedia: (m: NonNullable<ToolDef['media']>) => void }) {
  const f = group.kind.family
  if (f === 'video' || f === 'audio') {
    return <MediaFormat hasPicture={f === 'video'} gifOk={gifOk} onPick={(to) => (to === 'gif' ? onGif() : onMedia({ target: to, level: to === 'wav' ? 'keep' : 'balanced' }))} />
  }
  return <p className="muted">{t('We can\'t convert these yet.')}</p>
}
