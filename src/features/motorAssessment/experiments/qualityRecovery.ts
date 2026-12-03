import type { Id } from '../catalog/demoScoringProfile'
import { requiredPoints } from '../catalog/metricPoints'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'

export interface QualityInterval {
  start: number
  end: number
  startFrame: number
  endFrame: number
  kind: 'usable' | 'soft_missing' | 'hard_break'
  reason: string
}

export interface MetricQualityRecovery {
  metric: Id
  intervals: QualityInterval[]
  longestUsableSpan: { start: number; end: number } | null
  usableFrames: number
  softMissingFrames: number
  hardBreakFrames: number
  repairedFrames: 0
  note: string
}

export function inspectMetricQuality(analysis: VideoAnalysis, metric: Id, nearLeft: boolean): MetricQualityRecovery {
  const points = requiredPoints(metric, nearLeft)
  const frameKinds = analysis.frames.map((frame, index) => {
    const previous = analysis.frames[index - 1]
    if (frame.issues.some(issue => issue === 'absent' || issue === 'multiple' || issue === 'scene_change') ||
      (previous && (frame.time <= previous.time || frame.time - previous.time > .15))) return { kind: 'hard_break' as const, reason: '无人、多人、切镜、主体变化或源 PTS 中断' }
    if (!points.every(point => jointVisible(frame.points[point]))) return { kind: 'soft_missing' as const, reason: '当前指标所需点低置信度或缺失' }
    return { kind: 'usable' as const, reason: '指标所需点可见' }
  })
  const intervals: QualityInterval[] = []
  frameKinds.forEach((entry, index) => {
    const previous = intervals.at(-1)
    if (previous && previous.kind === entry.kind && previous.reason === entry.reason) {
      previous.end = analysis.frames[index].time; previous.endFrame = index
    } else intervals.push({ start: analysis.frames[index].time, end: analysis.frames[index].time, startFrame: index, endFrame: index,
      kind: entry.kind, reason: entry.reason })
  })
  const runs: { start: number; end: number; duration: number }[] = []
  let start: number | null = null
  for (const interval of intervals) {
    const duration = interval.end - interval.start
    const bridgeable = interval.kind === 'soft_missing' && duration <= .1
    if (interval.kind === 'usable' || bridgeable) {
      if (start === null) start = interval.start
    } else if (start !== null) {
      runs.push({ start, end: interval.start, duration: interval.start - start }); start = null
    }
  }
  if (start !== null && analysis.frames.length) {
    const end = analysis.frames.at(-1)!.time; runs.push({ start, end, duration: end - start })
  }
  const longest = runs.sort((a, b) => b.duration - a.duration)[0]
  return { metric, intervals, longestUsableSpan: longest ? { start: longest.start, end: longest.end } : null,
    usableFrames: frameKinds.filter(value => value.kind === 'usable').length,
    softMissingFrames: frameKinds.filter(value => value.kind === 'soft_missing').length,
    hardBreakFrames: frameKinds.filter(value => value.kind === 'hard_break').length,
    repairedFrames: 0,
    note: '短时缺点只作为区间软标记，不插值、不制造关键点或事件；硬中断绝不跨越。' }
}
