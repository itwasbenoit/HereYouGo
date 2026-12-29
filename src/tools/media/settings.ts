// What the person can choose when converting video or pulling out sound, and the numbers that follow. Pure.
import { editedSize, isEdited, type Edit } from '../image-convert/edit.ts'

export type Target = 'mp4' | 'webm' | 'm4a' | 'mp3' | 'wav'
/** 'keep' copies the picture or sound as it is when it can (fast, no loss); the others re-encode. */
export type Level = 'keep' | 'small' | 'balanced' | 'high'

export interface MediaSettings {
  target: Target
  /** seconds into the file */
  start: number
  end: number
  /** picture height of the result; 0 = as it is */
  height: number
  level: Level
  /** leave the sound out of a video */
  mute: boolean
  /** turn, then cut a piece out of the picture (the same edit the photo and GIF tools use) */
  edit?: Edit
}

export interface TargetInfo { label: string; ext: string; mime: string; video: boolean; about: string }
export const TARGETS: Record<Target, TargetInfo> = {
  mp4: { label: 'MP4', ext: 'mp4', mime: 'video/mp4', video: true, about: 'Plays everywhere' },
  webm: { label: 'WebM', ext: 'webm', mime: 'video/webm', video: true, about: 'Made for websites' },
  m4a: { label: 'M4A', ext: 'm4a', mime: 'audio/mp4', video: false, about: 'Apple and most phones' },
  mp3: { label: 'MP3', ext: 'mp3', mime: 'audio/mpeg', video: false, about: 'Plays on anything' },
  wav: { label: 'WAV', ext: 'wav', mime: 'audio/wav', video: false, about: 'Untouched, but big' },
}
export const VIDEO_TARGETS: Target[] = ['mp4', 'webm']
export const AUDIO_TARGETS: Target[] = ['m4a', 'mp3', 'wav']
export const isVideoTarget = (t: Target) => TARGETS[t].video

/** What we learn about a file before touching it. */
export interface MediaInfo {
  /** bits per second of the whole file, when known (used to guess a copy) */
  sourceBitrate?: number
  duration: number
  video?: { width: number; height: number; fps: number; codec: string | null }
  audio?: { codec: string | null; /** bits per second, when known */ bitrate?: number; sampleRate: number; channels: number }
}

export const HEIGHTS = [1080, 720, 480, 360, 240]

export function defaultSettings(info: MediaInfo, target?: Target, level?: Level): MediaSettings {
  const t: Target = target ?? (info.video ? 'mp4' : 'mp3')
  return { target: t, start: 0, end: info.duration, height: 0, level: level ?? (isVideoTarget(t) ? 'balanced' : t === 'm4a' ? 'keep' : 'balanced'), mute: false }
}

/** Safe settings for this file: inside it, and a target it can make. */
export function clampSettings(s: MediaSettings, info: MediaInfo): MediaSettings {
  const start = Math.min(Math.max(0, s.start), Math.max(0, info.duration - 0.1))
  const end = Math.min(info.duration, Math.max(start + 0.1, s.end))
  let target = s.target
  if (isVideoTarget(target) && !info.video) target = 'mp3'
  const base = info.video ? sourceDims(info, s) : undefined
  const height = base && s.height > 0 && s.height < base[1] ? Math.round(s.height) : 0
  // a turned or cropped picture has to be drawn again, so there is nothing to copy as it is
  const level: Level = target === 'wav' ? 'keep' : s.level === 'keep' && isVideoTarget(target) && isEdited(s.edit) ? 'balanced' : s.level
  return { ...s, target, start, end, height, level }
}

/** The picture the result is made from: the video after any turn and crop. */
export function sourceDims(info: MediaInfo, s: Pick<MediaSettings, 'edit'>): [number, number] {
  const v = info.video!
  return isEdited(s.edit) ? editedSize(v.width, v.height, s.edit) : [v.width, v.height]
}

/** The pictures of the result: even sizes, because video encoders insist on them. */
export function outputDims(info: MediaInfo, s: Pick<MediaSettings, 'height' | 'edit'>): [number, number] | undefined {
  if (!info.video) return undefined
  const [w, h] = sourceDims(info, s)
  if (!s.height) return isEdited(s.edit) ? [Math.max(2, Math.round(w / 2) * 2), Math.max(2, Math.round(h / 2) * 2)] : [w, h]
  const oh = Math.max(2, Math.round(s.height / 2) * 2)
  return [Math.max(2, Math.round((oh * w) / h / 2) * 2), oh]
}

const BITS_PER_PIXEL: Record<Exclude<Level, 'keep'>, number> = { small: 0.035, balanced: 0.065, high: 0.11 }

/** Bits per second for the picture. VP9 gets the same look in about a fifth less. */
export function videoBitrate(w: number, h: number, fps: number, level: Exclude<Level, 'keep'>, target: Target): number {
  const bits = w * h * Math.min(60, Math.max(1, fps)) * BITS_PER_PIXEL[level] * (target === 'webm' ? 0.8 : 1)
  return Math.round(Math.min(80e6, Math.max(150e3, bits)))
}

/** Bits per second for the sound of a video, or for an MP3 / M4A. */
export function audioBitrate(target: Target, level: Exclude<Level, 'keep'>): number {
  if (target === 'mp3') return { small: 128e3, balanced: 192e3, high: 256e3 }[level]
  return { small: 96e3, balanced: 128e3, high: 192e3 }[level]
}

/** A guess at the size of the result, in bytes. Always label it as a guess. */
export function estimateBytes(info: MediaInfo, s: MediaSettings): number {
  const seconds = Math.max(0, s.end - s.start)
  const a = info.audio
  if (isVideoTarget(s.target)) {
    const v = info.video
    if (!v) return 0
    const sound = s.mute || !a ? 0 : s.level === 'keep' && a.bitrate ? a.bitrate : audioBitrate('mp4', s.level === 'keep' ? 'balanced' : s.level)
    if (s.level === 'keep') {
      // copied as it is: about the size of the part we keep
      return Math.round(((info.sourceBitrate ?? 0) || (v.width * v.height * v.fps * 0.1)) * seconds / 8 + sound * seconds / 8)
    }
    const [w, h] = outputDims(info, s)!
    return Math.round(((videoBitrate(w, h, v.fps, s.level, s.target) + sound) * seconds) / 8)
  }
  if (s.target === 'wav') return Math.round((a?.sampleRate ?? 44100) * Math.min(2, a?.channels ?? 2) * 2 * seconds)
  const rate = s.level === 'keep' && a?.bitrate && s.target === 'm4a' ? a.bitrate : audioBitrate(s.target, s.level === 'keep' ? 'balanced' : s.level)
  return Math.round((rate * seconds) / 8)
}

/** "photo.MOV" -> "photo.mp4" */
export function outputName(name: string, target: Target): string {
  return `${name.replace(/\.[^./\\]+$/, '') || 'file'}.${TARGETS[target].ext}`
}

/** A size beyond which holding the result in memory is a real risk. Never a block: a warning. */
export const BIG_RESULT = 1.5 * 1024 ** 3
/** Above this, where the browser can, we let the person pick the file first and write straight to disk. */
export const STREAM_ABOVE = 200 * 1024 ** 2
