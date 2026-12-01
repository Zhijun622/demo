import type { LandmarkFrame, MotorAssessmentSource } from '../../../types/motorAssessment'
import type { RawPoseFrame } from '../../../services/pose/rawPoseCapture'
import type { CaptureSetup } from '../calibration/cameraCalibration'

export type FrameTimingMethod = RawPoseFrame['timestampMethod'] | 'synthetic'
export type TimedRawFrame = Omit<RawPoseFrame, 'timestampMethod'> & { timestampMethod: FrameTimingMethod }
export interface FrameDiagnostics {
  frames: number
  poseFrames: number
  frameRate: number | null
  frameIntervalMs: number | null
  inferenceMs: number | null
  validPoseRate: number | null
  firstMediaTimeMs: number | null
  lastMediaTimeMs: number | null
  timestampMethod: FrameTimingMethod | null
}

function usable(frame: TimedRawFrame, setup: CaptureSetup) {
  const indices = setup.viewType === 'front' ? [0, 11, 12, 23, 24, 25, 26, 27, 28, 31, 32]
    : setup.nearSide === 'left' ? [0, 11, 23, 25, 27, 29, 31] : [0, 12, 24, 26, 28, 30, 32]
  return indices.every(index => {
    const point = frame.points[index]
    return !!point && point.visibility >= 0.5 && (point.presence ?? 1) >= 0.5 &&
      point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1
  })
}

export function framingStatus(frame: TimedRawFrame, setup: CaptureSetup) {
  const hips = (setup.nearSide === 'left' ? [frame.points[23]] : setup.nearSide === 'right'
    ? [frame.points[24]] : [frame.points[23], frame.points[24]]).map(point => point?.x)
  const centered = hips.every(x => x !== undefined) && hips.reduce<number>((sum, x) => sum + (x ?? 0), 0) / hips.length
  return { usable: usable(frame, setup), centered: typeof centered === 'number' && centered >= 0.2 && centered <= 0.8 }
}

export class CaptureBuffer {
  private samples: { frame: LandmarkFrame; frameTimestampMs: number; inferenceCompletedAt: number }[] = []
  private count = 0
  private poseCount = 0
  private first: TimedRawFrame | null = null
  private last: TimedRawFrame | null = null
  private inferenceSumMs = 0
  private readonly capacity = 12_000
  constructor(private setup: CaptureSetup, private source: MotorAssessmentSource, private takeId: string, private startedTick: number) {}

  acceptsSetup(frame: TimedRawFrame) {
    return frame.width === this.setup.width && frame.height === this.setup.height && frame.cameraId === this.setup.cameraId
  }

  append(input: TimedRawFrame) {
    if (!this.acceptsSetup(input) || (this.source === 'demo') !== (input.timestampMethod === 'synthetic') ||
      ![input.frameTimestampMs, input.mediaTimeMs, input.inferenceStartedAt, input.inferenceCompletedAt].every(Number.isFinite) ||
      input.frameTimestampMs < this.startedTick || input.inferenceCompletedAt < input.inferenceStartedAt ||
      (this.last && (input.mediaTimeMs <= this.last.mediaTimeMs || input.frameTimestampMs <= this.last.frameTimestampMs)) ||
      this.count >= this.capacity) return false
    const captureView = this.setup.viewType === 'front' ? { view: 'front' as const }
      : { view: 'side' as const, nearSide: this.setup.nearSide! }
    const frame: LandmarkFrame = {
      ...captureView, source: this.source, takeId: this.takeId, sampleIndex: this.count,
      mediaTimeMs: input.mediaTimeMs, sessionTimeMs: input.frameTimestampMs - this.startedTick,
      imageWidthPx: input.width, imageHeightPx: input.height, points: input.points.map(point => point && { ...point }),
    }
    this.samples.push({ frame, frameTimestampMs: input.frameTimestampMs, inferenceCompletedAt: input.inferenceCompletedAt })
    this.count++
    if (usable(input, this.setup)) this.poseCount++
    this.inferenceSumMs += input.inferenceCompletedAt - input.inferenceStartedAt
    this.first ??= input
    this.last = input
    return true
  }

  summarize(): FrameDiagnostics {
    const elapsed = this.first && this.last ? this.last.mediaTimeMs - this.first.mediaTimeMs : 0
    const presented = this.first?.presentedFrames != null && this.last?.presentedFrames != null
      ? this.last.presentedFrames - this.first.presentedFrames : this.count - 1
    return {
      frames: this.count, poseFrames: this.poseCount,
      frameRate: elapsed > 0 && presented > 0 ? 1000 * presented / elapsed : null,
      frameIntervalMs: elapsed > 0 && this.count > 1 ? elapsed / (this.count - 1) : null,
      inferenceMs: this.count && this.source === 'camera' ? this.inferenceSumMs / this.count : null,
      validPoseRate: this.count ? this.poseCount / this.count : null,
      firstMediaTimeMs: this.first?.mediaTimeMs ?? null, lastMediaTimeMs: this.last?.mediaTimeMs ?? null,
      timestampMethod: this.first?.timestampMethod ?? null,
    }
  }

  get full() { return this.count >= this.capacity }
  get rawSamples() { return this.samples as readonly (typeof this.samples)[number][] }
  clear() {
    this.samples = []
    this.first = this.last = null
    this.count = this.poseCount = this.inferenceSumMs = 0
  }
}

export function syntheticFrame(tick: number): TimedRawFrame {
  const points = Array.from({ length: 33 }, (_, index) => ({
    x: 0.46 + (index % 2) * 0.08, y: index < 11 ? 0.18 : 0.26 + (index - 11) * 0.025, visibility: 1, presence: 1,
  }))
  return {
    frameTimestampMs: tick, mediaTimeMs: tick, inferenceStartedAt: tick, inferenceCompletedAt: tick,
    timestampMethod: 'synthetic', presentedFrames: null, width: 640, height: 480, cameraId: null, points,
  }
}
