import { BlobSource, CanvasSink, Input, MATROSKA, MP4, QTFF, WEBM } from 'mediabunny'

export interface VideoMetadata {
  duration: number
  width: number
  height: number
  bytes: number
  estimatedFrameRate: number | null
  totalFrames: number | null
  method: 'webcodecs_pts' | 'browser_presented_pts'
  firstTime: number
}

export const videoLimits = { bytes: 200 * 1024 * 1024, seconds: 90, frames: 6000, pixels: 3840 * 2160 }
export const decodeHelp = '无法解码有效视频画面。请在设备上转换为 MP4（H.264）或 WebM（VP8 / VP9）后重试。'

export function validateVideoFile(file: Pick<File, 'size'>) {
  if (file.size === 0) throw new Error('文件为空，请重新选择视频。')
  if (file.size > videoLimits.bytes) throw new Error('视频超过 200 MB，请重新录制一个较短的完整试次。')
}

export function validateVideoMetadata(metadata: Pick<VideoMetadata, 'duration' | 'width' | 'height' | 'totalFrames'>) {
  if (![metadata.width, metadata.height, metadata.duration].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error(decodeHelp)
  }
  if (metadata.duration > videoLimits.seconds || (metadata.totalFrames ?? 0) > videoLimits.frames) {
    throw new Error('视频超过 90 秒或 6000 帧上限，请重新录制较短的完整试次。')
  }
  if (metadata.width * metadata.height > videoLimits.pixels) throw new Error('视频分辨率过高，请转换为 1080p 后重试。')
}

export interface DecodedVideo {
  metadata: VideoMetadata
  frames: () => AsyncGenerator<SourceFrame, void, unknown>
  sample: (time: number) => Promise<SourceFrame | null>
  close: () => void
}

export interface SourceFrame {
  canvas: HTMLCanvasElement | OffscreenCanvas
  timestamp: number
  duration: number | null
}

function onceLoaded(video: HTMLVideoElement, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: unknown) => {
      clearTimeout(timeout)
      video.removeEventListener('loadeddata', loaded)
      video.removeEventListener('error', failed)
      signal.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
    }
    const loaded = () => finish()
    const failed = () => finish(new Error(decodeHelp))
    const abort = () => finish(signal.reason)
    const timeout = window.setTimeout(failed, 8000)
    video.addEventListener('loadeddata', loaded, { once: true })
    video.addEventListener('error', failed, { once: true })
    signal.addEventListener('abort', abort, { once: true })
  })
}

function closeVideo(video: HTMLVideoElement) {
  video.pause()
  video.removeAttribute('src')
  video.load()
  video.remove()
}

export interface VideoDecodeOptions {
  /** Experiment-only override. The production path keeps its 960 px cap. */
  maxWidth?: number
}

async function nativeDecoder(file: File, url: string, signal: AbortSignal,
  options: VideoDecodeOptions = {}): Promise<DecodedVideo> {
  signal.throwIfAborted()
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  if (typeof video.requestVideoFrameCallback !== 'function') {
    throw new Error('浏览器无法提供可靠的帧时间戳，请使用支持 WebCodecs 的新版 Edge 或 Chrome。')
  }
  video.style.cssText = 'position:fixed;bottom:0;left:0;width:2px;height:2px;opacity:.01;pointer-events:none'
  document.body.append(video)
  try {
    const ready = onceLoaded(video, signal)
    video.src = url
    await ready
    const metadata: VideoMetadata = {
      duration: video.duration, width: video.videoWidth, height: video.videoHeight, bytes: file.size,
      estimatedFrameRate: null, totalFrames: null, method: 'browser_presented_pts', firstTime: 0,
    }
    validateVideoMetadata(metadata)
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(options.maxWidth ?? 960, metadata.width)
    canvas.height = Math.round(canvas.width * metadata.height / metadata.width)
    const context = canvas.getContext('2d')!
    async function* frames(): AsyncGenerator<SourceFrame, void, unknown> {
      video.playbackRate = 0.25
      try {
        while (!video.ended) {
          signal.throwIfAborted()
          const next = new Promise<SourceFrame | null>((resolve, reject) => {
            const finish = (frame: SourceFrame | null, error?: unknown) => {
              clearTimeout(timer)
              video.cancelVideoFrameCallback(callback)
              signal.removeEventListener('abort', abort)
              video.removeEventListener('ended', ended)
              video.removeEventListener('error', failed)
              if (error) reject(error)
              else resolve(frame)
            }
            const abort = () => finish(null, signal.reason)
            const ended = () => finish(null)
            const failed = () => finish(null, new Error(decodeHelp))
            const callback = video.requestVideoFrameCallback((_now, frame) => {
              context.drawImage(video, 0, 0, canvas.width, canvas.height)
              finish({ canvas, timestamp: frame.mediaTime, duration: null })
            })
            const timer = window.setTimeout(failed, 5000)
            signal.addEventListener('abort', abort, { once: true })
            video.addEventListener('ended', ended, { once: true })
            video.addEventListener('error', failed, { once: true })
            if (video.paused) void video.play().catch(failed)
          })
          const frame = await next
          if (!frame) break
          yield frame
        }
      } finally {
        video.pause()
      }
    }
    return { metadata, frames, sample: async () => null, close: () => closeVideo(video) }
  } catch (error) {
    closeVideo(video)
    throw error
  }
}

export async function openVideo(file: File, url: string, signal: AbortSignal,
  options: VideoDecodeOptions = {}): Promise<DecodedVideo> {
  validateVideoFile(file)
  signal.throwIfAborted()
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] })
  const dispose = () => input.dispose()
  signal.addEventListener('abort', dispose, { once: true })
  const close = () => { signal.removeEventListener('abort', dispose); dispose() }
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !await track.canDecode()) throw new Error(decodeHelp)
    const [width, height, firstTime, endTime] = await Promise.all([
      track.getDisplayWidth(), track.getDisplayHeight(), track.getFirstTimestamp(), track.computeDuration(),
    ])
    const metadata: VideoMetadata = {
      duration: endTime - firstTime, width, height, bytes: file.size, estimatedFrameRate: null,
      totalFrames: null, method: 'webcodecs_pts', firstTime,
    }
    validateVideoMetadata(metadata)
    const stats = await track.computePacketStats()
    metadata.estimatedFrameRate = stats.averagePacketRate || null
    metadata.totalFrames = stats.packetCount
    validateVideoMetadata(metadata)
    if (!stats.packetCount) throw new Error(decodeHelp)
    const sink = new CanvasSink(track, { width: Math.min(options.maxWidth ?? 960, width), poolSize: 1 })
    const first = await sink.getCanvas(firstTime + 0.0005)
    if (!first) throw new Error(decodeHelp)
    const frame = (sample: NonNullable<typeof first>): SourceFrame => ({
      canvas: sample.canvas, timestamp: sample.timestamp, duration: sample.duration,
    })
    return {
      metadata, close,
      async *frames() { for await (const sample of sink.canvases()) yield frame(sample) },
      async sample(time) { const sample = await sink.getCanvas(time); return sample ? frame(sample) : null },
    }
  } catch (error) {
    close()
    signal.throwIfAborted()
    if (error instanceof Error && /超过|分辨率过高/.test(error.message)) throw error
    return nativeDecoder(file, url, signal, options)
  }
}
