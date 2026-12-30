// Any video or sound file -> MP4, WebM, M4A, MP3 or WAV. The browser's own decoders and encoders (WebCodecs, through
// Mediabunny) do the work; nothing is uploaded and no codec is downloaded (MP3 is a small encoder that loads when asked).
// Memory stays flat however big the input is, because the file is read in slices and frames are handled one at a time.
// The result is either held in memory (a Blob) or written straight to a file the person picked.
import {
  ALL_FORMATS, BlobSource, BufferTarget, canEncodeAudio, canEncodeVideo, Conversion, ConversionCanceledError, Input, Mp3OutputFormat, Mp4OutputFormat,
  Output, StreamTarget, WavOutputFormat, WebMOutputFormat, type StreamTargetChunk,
} from 'mediabunny'
import { t } from '../../i18n/index.ts'
import { cropRect, isEdited, isFullCrop, turnedSize } from '../image-convert/edit.ts'
import {
  audioBitrate, clampSettings, isVideoTarget, outputDims, TARGETS, videoBitrate, type MediaInfo, type MediaSettings, type Target,
} from './settings.ts'

export class MediaError extends Error {
  code: 'unreadable' | 'no-picture' | 'no-sound' | 'cannot-decode' | 'cannot-encode' | 'cancelled' | 'failed'
  constructor(code: MediaError['code'], message: string) { super(message); this.code = code }
}

const open = (file: File) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS })

/** Length, picture and sound of a file, without decoding any of it. */
export async function probeMedia(file: File): Promise<MediaInfo> {
  const input = open(file)
  try {
    let v, a, duration
    try { [v, a, duration] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack(), input.computeDuration()]) } catch { throw new MediaError('unreadable', t("We couldn't read this file. It may be damaged, or not a video or sound file.")) }
    if (!v && !a) throw new MediaError('no-picture', t('There is no picture or sound in this file.'))
    const info: MediaInfo = { duration, sourceBitrate: duration > 0 ? (file.size * 8) / duration : undefined }
    if (v) {
      let fps = 30
      try { const st = await v.computePacketStats(60); if (st.averagePacketRate > 0) fps = Math.round(st.averagePacketRate) } catch { /* a nicety */ }
      info.video = { width: v.displayWidth, height: v.displayHeight, fps, codec: v.codec }
    }
    if (a) {
      let bitrate: number | undefined
      try { const st = await a.computePacketStats(200); if (st.averageBitrate > 0) bitrate = Math.round(st.averageBitrate) } catch { /* a nicety */ }
      info.audio = { codec: a.codec, bitrate, sampleRate: a.sampleRate, channels: a.numberOfChannels }
    }
    return info
  } finally { input.dispose() }
}

/** What this browser can make, asked of the browser itself. */
export interface Encoders { avc: boolean; vp9: boolean; aac: boolean }
export async function probeEncoders(): Promise<Encoders> {
  const size = { width: 1280, height: 720 }
  const ask = async (p: Promise<boolean>) => { try { return await p } catch { return false } }
  const [avc, vp9, aac] = await Promise.all([ask(canEncodeVideo('avc', size)), ask(canEncodeVideo('vp9', size)), ask(canEncodeAudio('aac'))])
  return { avc, vp9, aac }
}

/** A sink for the result. 'stream' writes to a file the person already chose, so nothing piles up in memory. */
export type Sink = { kind: 'buffer' } | { kind: 'file'; handle: FileSystemFileHandle }
export interface MediaResult { blob?: Blob; bytes: number; saved: boolean }

export async function convertMedia(file: File, wanted: MediaSettings, info: MediaInfo, sink: Sink, onProgress?: (fraction: number) => void): Promise<MediaResult> {
  const s = clampSettings(wanted, info)
  const target: Target = s.target
  const video = isVideoTarget(target)
  if (!video && !info.audio) throw new MediaError('no-sound', t('There is no sound in this video, so there is nothing to take out of it.'))

  const input = open(file)
  let writable: FileSystemWritableFileStream | undefined
  try {
    const buffer = sink.kind === 'buffer' ? new BufferTarget() : null
    if (sink.kind === 'file') writable = await sink.handle.createWritable()
    const out = new Output({
      format: target === 'mp4' || target === 'm4a' ? new Mp4OutputFormat() : target === 'webm' ? new WebMOutputFormat() : target === 'mp3' ? new Mp3OutputFormat() : new WavOutputFormat(),
      target: buffer ?? new StreamTarget(writable as unknown as WritableStream<StreamTargetChunk>, { chunked: true, chunkSize: 16 * 1024 * 1024 }),
    })

    const whole = s.start <= 0.001 && s.end >= info.duration - 0.001
    const opts: Parameters<typeof Conversion.init>[0] = { input, output: out, showWarnings: false, ...(whole ? {} : { trim: { start: s.start, end: s.end } }) }
    if (video) {
      if (s.mute || !info.audio) opts.audio = { discard: true }
      else if (s.level !== 'keep') opts.audio = { bitrate: audioBitrate('mp4', s.level), forceTranscode: true }
      const v = info.video!
      const edited = isEdited(s.edit)
      if (s.level !== 'keep' || s.height || edited) {
        const [w, h] = outputDims(info, s)!
        const level = s.level === 'keep' ? 'balanced' : s.level
        // turn first, then crop: the crop is in pixels of the picture as it looks after turning, like on the crop screen
        const [tw, th] = turnedSize(v.width, v.height, s.edit?.rotate ?? 0)
        const c = s.edit?.crop && !isFullCrop(s.edit.crop) ? cropRect(tw, th, s.edit.crop) : undefined
        opts.video = {
          codec: target === 'webm' ? 'vp9' : 'avc', bitrate: videoBitrate(w, h, v.fps, level, target), forceTranscode: true,
          ...(s.edit?.rotate ? { rotate: s.edit.rotate } : {}),
          ...(c ? { crop: { left: c.x, top: c.y, width: c.w, height: c.h } } : {}),
          ...(s.height || edited ? { width: w, height: h, fit: 'fill' as const } : {}),
        }
      }
    } else {
      opts.video = { discard: true }
      if (target === 'mp3') {
        const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder')
        registerMp3Encoder()
        opts.audio = { codec: 'mp3', bitrate: audioBitrate('mp3', s.level === 'keep' ? 'balanced' : s.level), forceTranscode: true }
      } else if (target === 'wav') opts.audio = { codec: 'pcm-s16', forceTranscode: true }
      else if (s.level !== 'keep') opts.audio = { codec: 'aac', bitrate: audioBitrate('m4a', s.level), forceTranscode: true }
      else opts.audio = { codec: 'aac' } // the same sound is copied when it is AAC already; otherwise it is encoded
    }

    let c: Conversion
    try { c = await Conversion.init(opts) } catch { throw new MediaError('cannot-encode', t("This browser can't make this kind of file.")) }
    if (!c.isValid) {
      const why = c.discardedTracks.map((d) => d.reason)
      if (why.includes('undecodable_source_codec')) throw new MediaError('cannot-decode', t("Your browser can't play this kind of file, so it can't convert it. Try Chrome, Edge or Safari, or a different file."))
      throw new MediaError('cannot-encode', t("This browser can't make this kind of file from this one."))
    }
    if (onProgress) c.onProgress = (p) => onProgress(Math.min(1, Math.max(0, p)))
    try { await c.execute() } catch (e) {
      if (e instanceof ConversionCanceledError) throw new MediaError('cancelled', 'Stopped.')
      throw e
    }
    if (sink.kind === 'file') {
      try { await writable!.close() } catch { /* the target closes it when finished */ }
      const bytes = (await sink.handle.getFile()).size
      return { bytes, saved: true }
    }
    const blob = new Blob([buffer!.buffer!], { type: TARGETS[target].mime })
    return { blob, bytes: blob.size, saved: false }
  } catch (e) {
    try { await writable?.abort() } catch { /* nothing was kept */ }
    if (e instanceof MediaError) throw e
    throw new MediaError('failed', e instanceof Error && e.message ? e.message : t('Something went wrong while converting.'))
  } finally { input.dispose() }
}
