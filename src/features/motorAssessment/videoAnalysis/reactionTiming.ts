import type { ReactionEvent } from './videoMeasurements'
import type { VideoAnalysis } from './videoPoseAnalyzer'
import { usableFrame } from './videoQualityChecker'

// Engineering resolution budget for visually marked source frames, pending protocol validation.
export const reactionTimingPolicy = { minObservedFps: 24, maxEventStepSeconds: .05 } as const
type Bracket = { previous: number; observed: number }
export interface TrialTiming {
  id: string
  stimulus: Bracket | null
  response: Bracket | null
  rangeMs: [number, number] | null
  status: 'eligible' | 'needs_review' | 'no_response' | 'invalid' | 'not_applicable'
  reason: string
}
export function reviewTrialTiming(analysis: VideoAnalysis, trials: ReactionEvent[], reviewedPoor = false): TrialTiming[] {
  const { frames, quality } = analysis
  const indices = new Map(frames.map((frame, i) => [frame.time, i]))
  const badClock = quality.rejectedTimestamps > 0 || frames.some((frame, i) =>
    !Number.isFinite(frame.time) || (i > 0 && frame.time <= frames[i - 1].time))
  const bracket = (time: number | null): Bracket | null => {
    const i = time === null ? undefined : indices.get(time)
    return i === undefined || i === 0 ? null : { previous: frames[i - 1].time, observed: frames[i].time }
  }
  const reviews = trials.map((trial): TrialTiming => {
    const stimulus = bracket(trial.stimulus)
    const response = bracket(trial.response)
    const rangeMs: [number, number] | null = stimulus && response && response.previous >= stimulus.observed
      ? [(response.previous - stimulus.observed) * 1000, (response.observed - stimulus.previous) * 1000] : null
    const evidence = { id: trial.id, stimulus, response, rangeMs }
    if (!trial.confirmed || trial.outcome === 'pending') return { ...evidence, status: 'needs_review', reason: '尚未人工确认事件' }
    if (trial.outcome === 'invalid') return { ...evidence, status: 'invalid', reason: '人工标为无效' }
    if (trial.outcome === 'no_response') return { ...evidence, status: 'no_response', reason: '已确认无响应' }
    if (trial.signal !== 'go') return { ...evidence, status: 'not_applicable', reason: '红灯试次' }
    let reason = ''
    if (reviewedPoor || quality.status === 'retake' || quality.status === 'undecodable') reason = '画面质量不足'
    else if (badClock) reason = '源时间戳无效、重复或倒退'
    else if ((quality.processedRate ?? 0) < reactionTimingPolicy.minObservedFps) reason = '整段实际采样率不足'
    else if (!rangeMs || !stimulus || !response) reason = '事件缺少相邻源帧'
    else if ([stimulus, response].some(b => b.observed - b.previous > reactionTimingPolicy.maxEventStepSeconds + 1e-8)) reason = '事件附近采样间隔过长'
    else if (frames.slice(indices.get(stimulus.previous), indices.get(response.observed)! + 1).some((frame, i, part) =>
      !usableFrame(frame) || frame.issues.includes('scene_change') || (i > 0 && frame.time - part[i - 1].time > .15))) reason = '试次内画面或时间不连续'
    return { ...evidence, status: reason ? 'needs_review' : 'eligible', reason: reason || '计时质量合格' }
  })
  const eligible = reviews.filter(row => row.status === 'eligible')
  for (const row of eligible) {
    if (eligible.some(other => other !== row && row.stimulus!.observed < other.response!.observed &&
      other.stimulus!.observed < row.response!.observed)) {
      row.status = 'needs_review'
      row.reason = '刺激与其他响应区间重叠'
    }
  }
  return reviews
}

