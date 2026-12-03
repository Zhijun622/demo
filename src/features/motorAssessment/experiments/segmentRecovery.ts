import type { Id } from '../catalog/demoScoringProfile'
import { detectContacts, readGait } from '../catalog/gaitDetection'
import { requiredPoints } from '../catalog/metricPoints'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'

export type RecoveryScheme = 'G0_global' | 'G1_longest' | 'G2_metric_specific' | 'G3_metric_specific_review'
export interface ValidSegment { startIndex: number; endIndex: number; start: number; end: number; duration: number; frames: number; coverage: number; reason: string }

function validForMetric(analysis: VideoAnalysis, index: number, metric: Id, reviewUncertain: boolean) {
  const frame = analysis.frames[index]
  if (frame.issues.some(issue => issue === 'absent' || issue === 'multiple' || issue === 'scene_change')) return false
  if (!reviewUncertain && frame.issues.includes('occlusion')) return false
  return requiredPoints(metric, true).every(point => jointVisible(frame.points[point]))
}

export function metricSegments(analysis: VideoAnalysis, metric: Id, scheme: RecoveryScheme): ValidSegment[] {
  if (scheme === 'G0_global') return analysis.frames.length ? [{ startIndex: 0, endIndex: analysis.frames.length - 1,
    start: analysis.frames[0].time, end: analysis.frames.at(-1)!.time, duration: analysis.frames.at(-1)!.time - analysis.frames[0].time,
    frames: analysis.frames.length, coverage: analysis.quality.coverage, reason: '原全段' }] : []
  const review = scheme === 'G3_metric_specific_review'
  const segments: ValidSegment[] = []
  let start = -1
  const close = (end: number) => {
    if (start < 0 || end < start) return
    const duration = analysis.frames[end].time - analysis.frames[start].time
    segments.push({ startIndex: start, endIndex: end, start: analysis.frames[start].time, end: analysis.frames[end].time,
      duration, frames: end - start + 1, coverage: 1, reason: review ? '指标点连续；允许人工复核标记' : '指标点连续' })
    start = -1
  }
  analysis.frames.forEach((frame, index) => {
    const brokenTime = index > 0 && (frame.time <= analysis.frames[index - 1].time || frame.time - analysis.frames[index - 1].time > .12)
    const valid = validForMetric(analysis, index, metric, review)
    if (brokenTime) close(index - 1)
    if (!valid) close(index - 1)
    else if (start < 0) start = index
  })
  close(analysis.frames.length - 1)
  return segments.sort((a, b) => b.duration - a.duration)
}

export function recoverGaitMetric(analysis: VideoAnalysis, metric: 'M02' | 'M03' | 'M04' | 'M05', scheme: RecoveryScheme,
  direction: 1 | -1, distanceMeters: number | null) {
  const segments = metricSegments(analysis, metric, scheme)
  const candidates = segments.map(segment => ({ segment, evidence: detectContacts(analysis, segment.start, segment.end, direction) }))
  const usable = candidates.find(candidate => candidate.evidence.grade !== 'C') ?? candidates[0]
  if (!usable) return { segment: null, evidence: null, reading: null, reason: '没有连续可分析区间。', allSegments: segments }
  const result = readGait(metric, usable.evidence, metric === 'M03' ? distanceMeters : null)
  return { segment: usable.segment, evidence: usable.evidence, reading: result.reading, reason: result.reason, allSegments: segments }
}
