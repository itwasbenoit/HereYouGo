import { useEffect, useRef, useSyncExternalStore } from 'react'
import { JobBoard, type BoardOptions, type Jobs } from '../lib/jobs.ts'

/** A board of slow jobs (see lib/jobs.ts), shared by the video, sound, GIF and combine benches. Re-renders when any job changes. */
export function useJobs<T>(options?: BoardOptions<T>): { board: JobBoard<T>; jobs: Jobs<T> } {
  const ref = useRef<JobBoard<T>>(null as unknown as JobBoard<T>)
  ref.current ??= new JobBoard<T>(options)
  const board = ref.current
  const jobs = useSyncExternalStore(board.subscribe, board.snapshot)
  useEffect(() => () => board.dispose(), [board])
  return { board, jobs }
}

/** Ask the browser to keep the screen on while a long job runs. Not every browser can; then it is simply skipped. */
export async function wakeLock(): Promise<() => void> {
  const lock = await (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen')
  return () => { void lock?.release().catch(() => {}) }
}
