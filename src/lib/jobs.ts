import { t } from '../i18n/index.ts'
// Slow work that starts on a button: converting a video, making a GIF. One board holds a job per id (usually one per file)
// and knows the whole life of each: running with progress, cancelled, failed, done, and "out of date" once the settings
// it was made from have changed. Framework-free, so it is tested without a browser; `hub/useJobs.ts` wires it to React.

export interface JobState<T> {
  /** the finished result */
  out?: T
  /** the settings key `out` was made from */
  madeFrom?: string
  /** 0..1 while running, undefined when not */
  progress?: number
  /** plain-words reason the last run failed */
  failed?: string
}
export type Jobs<T> = Readonly<Record<string, JobState<T>>>

/** What the work gets: a way to report progress, to say how it can be stopped, and to ask whether it already was. */
export interface JobCtx { report: (fraction: number) => void; onCancel: (stop: () => void) => void; cancelled: () => boolean }

export interface BoardOptions<T> {
  /** free what a result holds (an object URL) when it is replaced, dropped or the board is disposed */
  release?: (out: T) => void
  /** held for as long as any job runs (a screen wake lock). Returns how to let go. */
  keepAwake?: () => Promise<() => void>
}

interface Run { stop?: () => void }

export class JobBoard<T> {
  private jobs: Jobs<T> = {}
  private live = new Map<string, Run>()
  private subs = new Set<() => void>()
  private awake: (() => void) | undefined
  private o: BoardOptions<T>
  constructor(options: BoardOptions<T> = {}) { this.o = options }

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  /** A new object every time something changes, so React can tell. */
  snapshot = (): Jobs<T> => this.jobs
  private set(id: string, patch: Partial<JobState<T>> | null) {
    const next = { ...this.jobs }
    if (patch) next[id] = { ...next[id], ...patch }; else delete next[id]
    this.jobs = next
    this.subs.forEach((f) => f())
  }

  get = (id: string): JobState<T> => this.jobs[id] ?? {}
  busy = (id: string) => this.jobs[id]?.progress !== undefined
  /** a result exists and still matches the settings it was made from */
  fresh = (id: string, key: string) => !!this.jobs[id]?.out && this.jobs[id].madeFrom === key

  /** Run `work` for `id`. A run already going for the same id is stopped first. Resolves when this run is over, however it ended. */
  async start(id: string, key: string, work: (ctx: JobCtx) => Promise<T>): Promise<void> {
    this.live.get(id)?.stop?.()
    const run: Run = {}
    this.live.set(id, run)
    const mine = () => this.live.get(id) === run
    this.set(id, { progress: 0, failed: undefined })
    const lock = this.o.keepAwake && this.live.size === 1 ? await this.o.keepAwake().catch(() => undefined) : undefined
    if (lock) this.awake = lock
    try {
      const out = await work({ report: (f) => { if (mine()) this.set(id, { progress: f }) }, onCancel: (stop) => { run.stop = stop }, cancelled: () => !mine() })
      if (!mine()) { this.o.release?.(out); return }
      const old = this.jobs[id]?.out
      if (old) this.o.release?.(old)
      this.set(id, { progress: undefined, madeFrom: key, out })
    } catch (e) {
      if (!mine() || (e as { code?: string }).code === 'cancelled') return
      this.set(id, { progress: undefined, failed: (e as Error).message || t('Something went wrong. Try again.') })
    } finally {
      if (mine()) this.live.delete(id)
      if (!this.live.size) { this.awake?.(); this.awake = undefined }
    }
  }

  /** Stop one job (or all of them). Whatever result was there before stays. */
  cancel(id?: string) {
    for (const k of id ? [id] : [...this.live.keys()]) {
      const run = this.live.get(k)
      if (!run) continue
      this.live.delete(k)
      run.stop?.()
      this.set(k, { progress: undefined })
    }
    if (!this.live.size) { this.awake?.(); this.awake = undefined }
  }

  /** Forget a job and free its result (its file was removed, or the output kind changed). */
  drop(id: string) {
    this.cancel(id)
    const old = this.jobs[id]?.out
    if (old) this.o.release?.(old)
    if (id in this.jobs) this.set(id, null)
  }

  /** The page is going away: stop everything and free everything. */
  dispose() { this.cancel(); for (const id of Object.keys(this.jobs)) this.drop(id) }
}
