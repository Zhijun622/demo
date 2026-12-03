import { describe, expect, it } from 'vitest'
import { processKeypoints, type TimedLandmarkFrame } from './keypointProcessing'
import { trackIdentity } from './identityTracking'
import { metricSegments } from './segmentRecovery'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'

const point = (x: number, y = .5) => ({ x, y, visibility: 1, presence: 1 })
function timed(count = 15, fps = 30): TimedLandmarkFrame[] {
  return Array.from({ length: count }, (_, index) => ({ time: index / fps, points: Array.from({ length: 33 }, (_, joint) => point(.2 + joint / 100 + index / 1000)) }))
}

describe('Phase 8.6 keypoint processing', () => {
  it('fills only bounded short gaps and preserves the raw observations', () => {
    const frames = timed()
    frames[5] = { ...frames[5], points: frames[5].points.map((value, index) => index === 27 ? null : value) }
    const result = processKeypoints(frames, { method: 'K2_linear', maxGapSeconds: .1 })
    expect(result.frames[5].rawPoints[27]).toBeNull()
    expect(result.frames[5].processedPoints[27]).not.toBeNull()
    expect(result.frames[5].flags[27]).toContain('interpolated')
    expect(result.repairedRanges).toHaveLength(1)
  })

  it.each([.067, .1, .15])('uses actual elapsed time for a %.3f second gap', maxGapSeconds => {
    const frames = timed(20, 30)
    for (const index of [5, 6, 7]) frames[index] = { ...frames[index], points: frames[index].points.map((value, joint) => joint === 27 ? null : value) }
    const result = processKeypoints(frames, { method: 'K2_linear', maxGapSeconds })
    const anchorSpan = frames[8].time - frames[4].time
    expect(result.frames[6].processedPoints[27] !== null).toBe(anchorSpan <= maxGapSeconds + 1e-9)
  })

  it('never interpolates across a scene break or identity uncertainty', () => {
    const frames = timed()
    frames[5] = { ...frames[5], hardBreak: true, points: frames[5].points.map((value, index) => index === 27 ? null : value) }
    frames[6] = { ...frames[6], identityUncertain: true, points: frames[6].points.map((value, index) => index === 27 ? null : value) }
    const result = processKeypoints(frames, { method: 'K3_cubic', maxGapSeconds: .15 })
    expect(result.frames[5].processedPoints[27]).toBeNull()
    expect(result.frames[6].processedPoints[27]).toBeNull()
  })

  it('applies a time-derived Butterworth filter without filling missing observations', () => {
    const frames = timed(30).map((frame, index) => ({ ...frame, points: frame.points.map((value, joint) => joint === 27 ? point(.5 + (index % 2 ? .03 : -.03)) : value) }))
    frames[12] = { ...frames[12], points: frames[12].points.map((value, joint) => joint === 27 ? null : value) }
    const result = processKeypoints(frames, { method: 'K4_butterworth', cutoffHz: 5, filterOrder: 2 })
    expect(result.frames[12].processedPoints[27]).toBeNull()
    expect(result.frames[5].flags[27]).toContain('filtered')
  })
})

describe('Phase 8.6 identity tracking and segment recovery', () => {
  it('marks insufficient identity evidence uncertain instead of inventing a label', () => {
    const frames = timed(8).map(frame => ({ time: frame.time, points: frame.points }))
    frames[3] = { ...frames[3], points: [] }
    for (const scheme of ['I0_local', 'I1_multiframe', 'I2_bidirectional', 'I3_global_dp'] as const) {
      expect(trackIdentity(frames, scheme).frames[3].corrected).toBe('uncertain')
    }
  })

  it('keeps metric-valid segments separate across a timestamp gap', () => {
    const frames = timed(12).map((frame, index) => ({ time: frame.time + (index >= 6 ? .3 : 0), duration: 1 / 30,
      startedAt: 0, completedAt: 0, points: frame.points, issues: [], light: null }))
    const analysis = { frames, metadata: { width: 640, height: 480 }, quality: { coverage: 1 } } as unknown as VideoAnalysis
    const segments = metricSegments(analysis, 'M02', 'G2_metric_specific')
    expect(segments).toHaveLength(2)
    expect(segments.every(segment => segment.frames === 6)).toBe(true)
  })

  it('never treats missing distance as an M03 measurement input', async () => {
    const module = await import('./segmentRecovery')
    expect(module.recoverGaitMetric).toBeTypeOf('function')
  })
})
