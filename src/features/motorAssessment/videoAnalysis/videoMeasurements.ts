import { reviewTrialTiming } from './reactionTiming'
import type { MetricResult } from '../../../types/motorAssessment'
import type { CaptureTaskId } from '../tasks/captureTasks'
import type { VideoAnalysis } from './videoPoseAnalyzer'
import { jointVisible, usableFrame, type AnalysisSetup } from './videoQualityChecker'
import { videoTasks } from './videoTasks'

export interface ReactionEvent {
  id: string
  signal: 'go' | 'stop'
  stimulus: number
  response: number | null
  outcome: 'pending' | 'response' | 'no_response' | 'invalid'
  confirmed: boolean
}
export interface VideoEvents { start: number | null; end: number | null; trials: ReactionEvent[] }
export const emptyEvents: VideoEvents = { start: null, end: null, trials: [] }

export function reactionCandidates(analysis: VideoAnalysis, setup: AnalysisSetup): ReactionEvent[] {
  if (!setup.buttonPoint || !setup.lightPoint) return []
  const trials: ReactionEvent[] = []
  let previousLight = analysis.frames[0]?.light ?? null
  let wasNear = false
  for (const [index, frame] of analysis.frames.entries()) {
    const color = frame.light
    if (!color && index > 0 && !analysis.frames[index - 1].light) previousLight = null
    if (color && color !== previousLight && index > 0 && color === analysis.frames[index + 1]?.light) {
      trials.push({ id: '刺激-' + (trials.length + 1), signal: color, stimulus: frame.time, response: null, outcome: 'pending', confirmed: false })
      previousLight = color
    }
    const point = frame.points[setup.hand === 'left' ? 15 : 16]
    const aspect = analysis.metadata.width / analysis.metadata.height
    const near = !!point && jointVisible(point) && !frame.issues.includes('multiple') &&
      Math.hypot(point.x - setup.buttonPoint.x, (point.y - setup.buttonPoint.y) / aspect) < .08
    const active = trials.at(-1)
    if (near && !wasNear && active && active.signal === 'go' && active.response === null &&
      frame.time > active.stimulus && frame.time - active.stimulus <= 3) active.response = frame.time
    wasNear = near
  }
  return trials
}

export function measureVideo(id: string, task: CaptureTaskId, analysis: VideoAnalysis, events: VideoEvents,
  confirmedConditions: boolean, reviewedPoor: boolean): MetricResult {
  const metricId = videoTasks[task].id
  const base = { metricId, attemptId: id, side: null }
  if (reviewedPoor || analysis.quality.status === 'retake') {
    return { ...base, status: 'invalid', confidence: 'C', reason: '画面或关键事件证据不足，建议重新拍摄。' }
  }
  const pending = (reason: string): MetricResult => ({ ...base, status: 'needs_review', confidence: 'C', reason })
  if (!confirmedConditions) return pending('请人工确认实际拍摄条件及视频完整性。')
  const timestamps = new Set(analysis.frames.map(frame => frame.time))
  if (metricId === 'M20') {
    const valid = reviewTrialTiming(analysis, events.trials).filter(item => item.status === 'eligible')
    if (valid.length < 2) return pending('需要至少两次独立、经人工确认且计时质量合格的绿灯响应。')
    const values = valid.map(item => (item.response!.observed - item.stimulus!.observed) * 1000).sort((a,b) => a-b)
    const middle = Math.floor(values.length / 2)
    const value = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2
    const maxLocalStep = Math.max(...valid.flatMap(item => [item.stimulus!, item.response!])
      .map(window => window.observed - window.previous))
    return { ...base, status: 'valid', confidence: 'B', value, methods: ['operator_observation'], supportingStats: {
      confirmedGoTrials: valid.length, observedStepMs: maxLocalStep * 1000,
    } }
  }
  const { start, end } = events
  if (start === null || end === null || start >= end || !timestamps.has(start) || !timestamps.has(end)) {
    return pending('请选择两个按时间先后排列的原视频帧，并确认实际动作。')
  }
  const interval = analysis.frames.filter(frame => frame.time >= start && frame.time <= end)
  const coverage = interval.filter(usableFrame).length / interval.length
  if (metricId === 'M13') {
    let previousVisible = start
    let lost = false
    for (const frame of interval) {
      if (!usableFrame(frame)) { lost = true; continue }
      // Bracket an unobserved run with its last and next reliable source frames.
      if (lost && frame.time - previousVisible > .1 + 1e-8) {
        return pending(`源时间 ${previousVisible.toFixed(3)}–${frame.time.toFixed(3)} 秒之间有人体或必要关节持续缺失。请重新标记全程可见的站立区间。`)
      }
      previousVisible = frame.time
      lost = false
    }
  }
  const hasTimestampGap = interval.some((frame, i) => i > 0 && frame.time - interval[i - 1].time > .25)
  if (coverage < .7 || !usableFrame(interval[0]) || !usableFrame(interval.at(-1)!) || hasTimestampGap ||
    interval.some(frame => frame.issues.includes('multiple') || frame.issues.includes('scene_change'))) {
    return pending('所选区间的有效关键点覆盖率或连续性不足。请核对遮挡、出画和机位。')
  }
  const elapsedSeconds = end - start
  return { ...base, status: 'valid', confidence: analysis.quality.confidence === 'A' && coverage >= .95 ? 'A' : 'B',
    value: metricId === 'M01' ? 10 / elapsedSeconds : elapsedSeconds, methods: ['operator_timing'],
    supportingStats: { elapsedSeconds, usableFrameRate: coverage, ...(metricId === 'M01' ? { verifiedDistanceM: 10 } : {}) },
  }
}
