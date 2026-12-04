import { createPoseLandmarker, type PoseModelConfig } from '../../../services/pose/poseLandmarker'
import { openVideo, videoLimits, type SourceFrame, type VideoMetadata } from './videoDecoder'
import { frameIssues, qualityOf, torsoPoint, type AnalysisSetup, type AnalyzedFrame } from './videoQualityChecker'
import { extractRgbFrameEvidence } from '../experiments/rgbEvidence'

export type AnalysisProgress = { phase: 'model' | 'checking' | 'analyzing'; processed: number; total: number | null }
let running = false

export async function analyzeVideo(file: File, url: string, setup: AnalysisSetup, precheck: boolean,
  signal: AbortSignal, progress: (value: AnalysisProgress) => void,
  onPartial?: (snapshot: () => VideoAnalysis) => void) {
  if (running) throw new Error('另一项视频分析仍在释放资源，请稍后重试。')
  running = true
  try {
    const source = await openVideo(file, url, signal)
    try {
      progress({ phase: 'model', processed: 0, total: null })
      const { model, delegate, config } = await createPoseLandmarker({ numPoses: 2, signal, includeConfig:true })
      try {
        return await scanDecodedVideo(source, setup, precheck, signal, progress, (frame, modelTime) => model.detectForVideo(frame.canvas, modelTime).landmarks, delegate, onPartial, config)
      } finally { model.close() }
    } finally { source.close() }
  } finally { running = false }
}

export type AnalysisSource = Awaited<ReturnType<typeof openVideo>>
export type FrameDetector = (frame: SourceFrame, modelTime: number) => ReadonlyArray<ReadonlyArray<NonNullable<AnalyzedFrame['points'][number]>>>
export interface VideoAnalysis {
  metadata: VideoMetadata
  frames: AnalyzedFrame[]
  quality: ReturnType<typeof qualityOf>
  delegate: 'GPU' | 'CPU'
  modelConfig?: PoseModelConfig
}

async function* sampleFrames(source: AnalysisSource, fractions: number[]) {
  for (const fraction of fractions) {
    const frame = await source.sample(source.metadata.firstTime + fraction * source.metadata.duration)
    if (frame) yield frame
  }
}

export async function scanDecodedVideo(source: AnalysisSource, setup: AnalysisSetup, precheck: boolean, signal: AbortSignal,
  progress: (value: AnalysisProgress) => void, detect: FrameDetector, delegate: VideoAnalysis['delegate'],
  onPartial?: (snapshot: () => VideoAnalysis) => void, modelConfig?:PoseModelConfig): Promise<VideoAnalysis> {
  const fractions = [.02, .25, .5, .75, .96]
  const sampled = precheck && source.metadata.method === 'webcodecs_pts'
  const total = sampled ? fractions.length : source.metadata.totalFrames
  const iterator = sampled ? sampleFrames(source, fractions) : source.frames()
  const frames: AnalyzedFrame[] = []
  if (!precheck) onPartial?.(() => ({ metadata: source.metadata, frames, delegate,modelConfig,
    quality: qualityOf(source.metadata, setup.task, frames, rejected, true) }))
  const reader = document.createElement('canvas')
  reader.width = 80
  reader.height = 46
  const context = reader.getContext('2d', { willReadFrequently: true })!
  let observed = 0
  let lastTime = -Infinity
  let lastYield = performance.now()
  let rejected = 0
  let previousBackground: number[] = []
  let previousGray: Uint8Array | undefined
  let nextCheck = 0
  const phase = precheck ? 'checking' : 'analyzing'
  for await (const frame of iterator) {
    signal.throwIfAborted()
    if (++observed > videoLimits.frames) throw new Error('已超过 6000 帧上限，请重新录制较短的完整试次。')
    if (total && observed === 1) progress({ phase, processed: 0, total })
    if (!Number.isFinite(frame.timestamp) || frame.timestamp <= lastTime) { rejected++; continue }
    lastTime = frame.timestamp
    if (precheck && !sampled) {
      if (nextCheck >= fractions.length || frame.timestamp < fractions[nextCheck] * source.metadata.duration) continue
      nextCheck++
    }
    const startedAt = performance.now()
    const people = detect(frame, Math.max(0, (frame.timestamp - source.metadata.firstTime) * 1000))
    const completedAt = performance.now()
    const points = (people[0] ?? []).map(point => Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.visibility)
      ? { x: point.x, y: point.y, visibility: point.visibility, presence: point.presence } : null)
    const { width, height } = source.metadata
    const issues = frameIssues(points, people.length, setup, width / height)
    context.drawImage(frame.canvas, 0, 0, reader.width, reader.height)
    const background = [[1, 1], [72, 1], [1, 38], [72, 38]].map(([x, y]) => {
      const patch = context.getImageData(x, y, 7, 7).data
      return patch.reduce((sum, color, i) => sum + (i % 4 !== 3 ? color : 0), 0) / (7 * 7 * 3)
    })
    if (!precheck && background.filter((value, i) => Math.abs(value - previousBackground[i]) > 26).length >= 3) {
      issues.push('scene_change')
    }
    previousBackground = background
    const light = setup.lightPoint ? lightAt(context, reader, setup.lightPoint) : null
    const torso = setup.task === 'walk_10m' && setup.nearSide ? torsoPoint(points, setup.nearSide) : null
    const rgb = extractRgbFrameEvidence(context, reader, points, source.metadata.width, source.metadata.height, previousGray)
    previousGray = rgb.grayscale
    frames.push({ time: frame.timestamp, duration: frame.duration, startedAt, completedAt, points, torso, issues, light, imageEvidence:rgb.evidence })
    if (completedAt - lastYield > 45) {
      progress({ phase, processed: observed, total })
      await new Promise<void>(resolve => window.setTimeout(resolve, 0))
      lastYield = performance.now()
    }
  }
  signal.throwIfAborted()
  if (!frames.length) throw new Error('未能从视频解码出可分析的帧。')
  progress({ phase, processed: observed, total })
  const quality = qualityOf(source.metadata, setup.task, frames, rejected, !precheck)
  if (!precheck && source.metadata.totalFrames !== null && observed !== source.metadata.totalFrames) {
    quality.reasons.push('解码输出数量与容器帧数不一致，请逐段核对时间轴。')
    if (quality.status === 'ready') quality.status = 'limited'
    if (quality.confidence === 'A') quality.confidence = 'B'
  }
  return { metadata: source.metadata, frames, quality, delegate,modelConfig }
}

function lightAt(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement, point: { x: number; y: number }) {
  const x = Math.max(1, Math.min(canvas.width - 2, Math.round(point.x * canvas.width)))
  const y = Math.max(1, Math.min(canvas.height - 2, Math.round(point.y * canvas.height)))
  const pixels = context.getImageData(x - 1, y - 1, 3, 3).data
  let red = 0
  let green = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = pixels.subarray(i, i + 3)
    if (r > 85 && r > g * 1.25 && r > b * 1.25) red++
    if (g > 85 && g > r * 1.2 && g > b * 1.15) green++
  }
  return green >= 5 ? 'go' : red >= 5 ? 'stop' : null
}
