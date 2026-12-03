import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'

export type RepairMethod = 'K0_raw' | 'K1_flag' | 'K2_linear' | 'K3_cubic' | 'K4_butterworth' | 'K5_linear_butterworth'
export type KeypointFlag = 'missing' | 'non_finite' | 'out_of_range' | 'low_visibility' | 'low_presence' | 'jump' | 'interpolated' | 'filtered'

export interface TimedLandmarkFrame {
  time: number
  points: readonly (CameraLandmark | null)[]
  hardBreak?: boolean
  identityUncertain?: boolean
}

export interface ProcessingParameters {
  method: RepairMethod
  maxGapSeconds: number
  cutoffHz: number
  filterOrder: 2 | 4
  visibilityThreshold: number
  presenceThreshold: number
  maxNormalizedSpeedPerSecond: number
}

export interface ProcessedLandmarkFrame extends TimedLandmarkFrame {
  rawPoints: readonly (CameraLandmark | null)[]
  processedPoints: readonly (CameraLandmark | null)[]
  flags: Readonly<Record<number, readonly KeypointFlag[]>>
}

export interface ProcessedLandmarkSeries {
  parameters: ProcessingParameters
  frames: ProcessedLandmarkFrame[]
  repairedRanges: { point: number; start: number; end: number; method: RepairMethod }[]
}

export const defaultProcessingParameters: ProcessingParameters = {
  method: 'K0_raw', maxGapSeconds: .10, cutoffHz: 5, filterOrder: 2,
  visibilityThreshold: .5, presenceThreshold: .5, maxNormalizedSpeedPerSecond: 6,
}

const finite = (point: CameraLandmark | null | undefined) => !!point &&
  Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.visibility) &&
  (point.presence === undefined || Number.isFinite(point.presence))

function initialFlags(frames: readonly TimedLandmarkFrame[], parameters: ProcessingParameters) {
  return frames.map((frame, index) => {
    const flags: Record<number, KeypointFlag[]> = {}
    const count = Math.max(33, frame.points.length)
    for (let pointIndex = 0; pointIndex < count; pointIndex++) {
      const point = frame.points[pointIndex]
      const current: KeypointFlag[] = []
      if (!point) current.push('missing')
      else if (!finite(point)) current.push('non_finite')
      else {
        if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) current.push('out_of_range')
        if (point.visibility < parameters.visibilityThreshold) current.push('low_visibility')
        if ((point.presence ?? 1) < parameters.presenceThreshold) current.push('low_presence')
        const previous = frames[index - 1]
        const before = previous?.points[pointIndex]
        const dt = previous ? frame.time - previous.time : 0
        if (finite(before) && dt > 0 && dt <= .2 &&
          Math.hypot(point.x - before!.x, point.y - before!.y) / dt > parameters.maxNormalizedSpeedPerSecond) current.push('jump')
      }
      if (current.length) flags[pointIndex] = current
    }
    return flags
  })
}

const unusable = (flags: readonly KeypointFlag[] | undefined) => !flags?.includes('interpolated') && !!flags?.some(flag =>
  flag === 'missing' || flag === 'non_finite' || flag === 'out_of_range' || flag === 'low_visibility' || flag === 'low_presence' || flag === 'jump')

function interpolateValue(method: 'linear' | 'cubic', t: number, left: CameraLandmark, right: CameraLandmark,
  before: CameraLandmark | null, after: CameraLandmark | null, key: 'x' | 'y' | 'visibility' | 'presence') {
  const a = key === 'presence' ? left.presence ?? 1 : left[key]
  const b = key === 'presence' ? right.presence ?? 1 : right[key]
  if (method === 'linear' || !before || !after) return a + (b - a) * t
  const p0 = key === 'presence' ? before.presence ?? 1 : before[key]
  const p3 = key === 'presence' ? after.presence ?? 1 : after[key]
  const m0 = (b - p0) / 2
  const m1 = (p3 - a) / 2
  const t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b + (t3 - t2) * m1
}

function fillShortGaps(frames: readonly TimedLandmarkFrame[], points: (CameraLandmark | null)[][],
  flags: Record<number, KeypointFlag[]>[], parameters: ProcessingParameters, method: 'linear' | 'cubic',
  repairedRanges: ProcessedLandmarkSeries['repairedRanges']) {
  for (let pointIndex = 0; pointIndex < 33; pointIndex++) {
    let index = 0
    while (index < frames.length) {
      if (!unusable(flags[index][pointIndex])) { index++; continue }
      const start = index
      while (index < frames.length && unusable(flags[index][pointIndex])) index++
      const end = index - 1, leftIndex = start - 1, rightIndex = index
      if (leftIndex < 0 || rightIndex >= frames.length) continue
      if (frames.slice(start, rightIndex + 1).some(frame => frame.hardBreak || frame.identityUncertain)) continue
      const left = points[leftIndex][pointIndex], right = points[rightIndex][pointIndex]
      const gap = frames[rightIndex].time - frames[leftIndex].time
      if (!left || !right || gap <= 0 || gap > parameters.maxGapSeconds + 1e-9) continue
      const before = points[leftIndex - 1]?.[pointIndex] ?? null
      const after = points[rightIndex + 1]?.[pointIndex] ?? null
      for (let frameIndex = start; frameIndex <= end; frameIndex++) {
        const t = (frames[frameIndex].time - frames[leftIndex].time) / gap
        points[frameIndex][pointIndex] = {
          x: interpolateValue(method, t, left, right, before, after, 'x'),
          y: interpolateValue(method, t, left, right, before, after, 'y'),
          visibility: Math.max(0, Math.min(1, interpolateValue(method, t, left, right, before, after, 'visibility'))),
          presence: Math.max(0, Math.min(1, interpolateValue(method, t, left, right, before, after, 'presence'))),
        }
        flags[frameIndex][pointIndex] = [...(flags[frameIndex][pointIndex] ?? []), 'interpolated']
      }
      repairedRanges.push({ point: pointIndex, start: frames[start].time, end: frames[end].time, method: parameters.method })
    }
  }
}

function biquad(values: number[], sampleRate: number, cutoffHz: number, reverse: boolean) {
  const output = values.slice()
  const frequency = Math.min(cutoffHz, sampleRate * .45)
  const omega = 2 * Math.PI * frequency / sampleRate
  const cosine = Math.cos(omega), sine = Math.sin(omega), q = Math.SQRT1_2
  const alpha = sine / (2 * q)
  const b0 = (1 - cosine) / 2, b1 = 1 - cosine, b2 = b0, a0 = 1 + alpha, a1 = -2 * cosine, a2 = 1 - alpha
  let x1 = values[reverse ? values.length - 1 : 0], x2 = x1, y1 = x1, y2 = x1
  for (let step = 0; step < values.length; step++) {
    const index = reverse ? values.length - 1 - step : step
    const x0 = values[index]
    const y0 = (b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
    output[index] = y0
    x2 = x1; x1 = x0; y2 = y1; y1 = y0
  }
  return output
}

function filterSegments(frames: readonly TimedLandmarkFrame[], points: (CameraLandmark | null)[][],
  flags: Record<number, KeypointFlag[]>[], parameters: ProcessingParameters) {
  for (let pointIndex = 0; pointIndex < 33; pointIndex++) {
    let start = 0
    while (start < frames.length) {
      while (start < frames.length && (!points[start][pointIndex] || unusable(flags[start][pointIndex]) || frames[start].hardBreak || frames[start].identityUncertain)) start++
      let end = start + 1
      while (end < frames.length && points[end][pointIndex] && !unusable(flags[end][pointIndex]) && !frames[end].hardBreak && !frames[end].identityUncertain && frames[end].time > frames[end - 1].time && frames[end].time - frames[end - 1].time <= .15) end++
      if (end - start < 7) { start = end; continue }
      const intervals = frames.slice(start + 1, end).map((frame, i) => frame.time - frames[start + i].time).filter(value => value > 0)
      const sorted = [...intervals].sort((a, b) => a - b)
      const dt = sorted[Math.floor(sorted.length / 2)]
      const sampleRate = 1 / dt
      if (!Number.isFinite(sampleRate) || sampleRate <= parameters.cutoffHz * 2.2) { start = end; continue }
      for (const key of ['x', 'y'] as const) {
        let values = points.slice(start, end).map(row => row[pointIndex]![key])
        const passes = parameters.filterOrder / 2
        for (let pass = 0; pass < passes; pass++) {
          values = biquad(biquad(values, sampleRate, parameters.cutoffHz, false), sampleRate, parameters.cutoffHz, true)
        }
        values.forEach((value, offset) => {
          const frameIndex = start + offset
          points[frameIndex][pointIndex] = { ...points[frameIndex][pointIndex]!, [key]: value }
          flags[frameIndex][pointIndex] = [...(flags[frameIndex][pointIndex] ?? []), 'filtered']
        })
      }
      start = end
    }
  }
}

export function processKeypoints(input: readonly TimedLandmarkFrame[], overrides: Partial<ProcessingParameters>): ProcessedLandmarkSeries {
  const parameters = { ...defaultProcessingParameters, ...overrides }
  const flags = initialFlags(input, parameters)
  const points = input.map(frame => frame.points.map(point => point ? { ...point } : null))
  const repairedRanges: ProcessedLandmarkSeries['repairedRanges'] = []
  if (parameters.method === 'K2_linear' || parameters.method === 'K5_linear_butterworth') {
    fillShortGaps(input, points, flags, parameters, 'linear', repairedRanges)
  } else if (parameters.method === 'K3_cubic') {
    fillShortGaps(input, points, flags, parameters, 'cubic', repairedRanges)
  }
  if (parameters.method === 'K4_butterworth' || parameters.method === 'K5_linear_butterworth') {
    filterSegments(input, points, flags, parameters)
  }
  return {
    parameters, repairedRanges,
    frames: input.map((frame, index) => ({ ...frame, rawPoints: frame.points, processedPoints: points[index], points: points[index], flags: flags[index] })),
  }
}
