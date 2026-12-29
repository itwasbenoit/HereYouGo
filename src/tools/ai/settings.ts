// The smart edits a person can switch on for pictures, in the one photo workbench. Pure data.
// Removing or blurring the background is a choice of its own. Making a picture bigger is not: it is the Size slider
// going past "Original" (see image-convert/size.ts), and arrives here as a `factor`.

export type Background = 'keep' | 'remove' | 'blur'
export interface AiSettings { background: Background }
/** What to do to one picture: the settings, and how many times bigger it has to become (1 = not at all). */
export interface AiJob extends AiSettings { factor: 1 | 2 | 4 }

export const AI_OFF: AiSettings = { background: 'keep' }
export const aiActive = (a: AiJob) => a.background !== 'keep' || a.factor > 1
/** Same key = same intermediate picture, so changing crop, quality or format later never repeats the slow work. */
export const aiKey = (a: AiJob) => `${a.background}-${a.factor}`

/** photo.jpg + job -> "photo-nobg", "photo-bigger", "photo-nobg-bigger": what the saved file is called before its extension. */
export function aiName(original: string, a: AiJob): string {
  const base = original.replace(/\.[^./\\]+$/, '') || 'picture'
  return [base, a.background === 'remove' ? 'nobg' : a.background === 'blur' ? 'blurbg' : '', a.factor > 1 ? 'bigger' : ''].filter(Boolean).join('-')
}
