// Small text helpers every workbench needs: file names and times. One copy.

/** "holiday.final.jpg" -> "holiday.final". Falls back when nothing is left. */
export const baseName = (name: string, fallback = 'file') => name.replace(/\.[^./\\]+$/, '') || fallback

/** 7 of 120 -> "007", so file names sort in order. */
export const pad = (n: number, of: number) => String(n).padStart(String(of).length, '0')

/** 83.4 -> "1:23.4" */
export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`
