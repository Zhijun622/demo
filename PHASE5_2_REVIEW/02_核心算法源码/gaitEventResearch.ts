import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { detectContacts } from '../catalog/gaitDetection'
import type { GaitFeatureId, GaitSide, GaitSignalSample, TimedSignalValue } from './gaitSignals'
import { featureSeries } from './gaitSignals'

export type GaitEventMethod = 'C0_production' | 'C1_heel_position' | 'C2_toe_position' | 'C3_ankle_position' |
  'C4_position_velocity' | 'C5_motion_state' | 'C6_multi_signal'
export type ResearchEventType = 'IC' | 'TO' | 'UNKNOWN'
export type ResearchEventSide = GaitSide | 'UNKNOWN'

export interface ResearchGaitEvent {
  time: number
  sourceFrame: number
  eventType: ResearchEventType
  side: ResearchEventSide
  quality: number
  evidence: readonly string[]
  continuity: 'continuous' | 'edge' | 'gap_nearby'
  interpolated: boolean
  accepted: boolean
  rejectionReason: string | null
}

export interface GaitEventExperimentResult {
  method: GaitEventMethod
  events: ResearchGaitEvent[]
  candidates: ResearchGaitEvent[]
  status: 'research_candidate' | 'needs_review' | 'unmeasurable'
  reason: string
  parameters: Readonly<Record<string, number | string | boolean>>
}

const quantile = (values: number[], q: number) => {
  const sorted = values.slice().sort((a, b) => a - b)
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q)))]
}

function seriesFor(samples: readonly GaitSignalSample[], feature: GaitFeatureId, side: GaitSide, direction: 1 | -1) {
  return featureSeries(samples, feature, side).map(sample => ({ ...sample, value: sample.value * direction }))
}

function extrema(series: readonly TimedSignalValue[], side: ResearchEventSide, eventType: ResearchEventType,
  mode: 'max' | 'min', requireVelocity = false, requireMotionState = false): ResearchGaitEvent[] {
  const values = series.filter(sample => sample.observed && Number.isFinite(sample.value)).map(sample => sample.value)
  if (values.length < 9) return []
  const range = quantile(values, .9) - quantile(values, .1)
  const prominence = Math.max(.035, range * .18)
  const output: ResearchGaitEvent[] = []
  for (let index = 2; index < series.length - 2; index++) {
    const sample = series[index]
    if (!sample.observed || !series[index - 1].observed || !series[index + 1].observed) continue
    const center = mode === 'max' ? sample.value : -sample.value
    const before = mode === 'max' ? series[index - 1].value : -series[index - 1].value
    const after = mode === 'max' ? series[index + 1].value : -series[index + 1].value
    if (center < before || center <= after) continue
    let left = index, right = index
    while (left > 0 && sample.time - series[left - 1].time <= .45 && series[left - 1].observed) left--
    while (right + 1 < series.length && series[right + 1].time - sample.time <= .45 && series[right + 1].observed) right++
    const leftValues = series.slice(left, index + 1).map(value => mode === 'max' ? value.value : -value.value)
    const rightValues = series.slice(index, right + 1).map(value => mode === 'max' ? value.value : -value.value)
    const rise = center - Math.min(...leftValues), fall = center - Math.min(...rightValues)
    const dtBefore = sample.time - series[index - 1].time, dtAfter = series[index + 1].time - sample.time
    const velocityBefore = dtBefore > 0 ? (sample.value - series[index - 1].value) / dtBefore : Number.NaN
    const velocityAfter = dtAfter > 0 ? (series[index + 1].value - sample.value) / dtAfter : Number.NaN
    const continuous = dtBefore > 0 && dtAfter > 0 && dtBefore <= .15 && dtAfter <= .15
    let rejectionReason: string | null = null
    if (rise < prominence || fall < prominence) rejectionReason = '双侧突出度不足'
    else if (!continuous) rejectionReason = '候选附近源 PTS 不连续'
    else if (requireVelocity && !(velocityBefore * velocityAfter <= 0)) rejectionReason = '候选附近未观察到速度换向'
    else if (requireMotionState && Math.abs(velocityBefore - velocityAfter) < .18) rejectionReason = '摆动到支撑的状态变化不足'
    const quality = Math.max(0, Math.min(1, Math.min(rise, fall) / Math.max(prominence * 2, 1e-6)))
    output.push({ time: sample.time, sourceFrame: sample.sourceFrame, eventType, side, quality,
      evidence: [`prominence=${Math.min(rise, fall).toFixed(4)}`, `threshold=${prominence.toFixed(4)}`,
        `velocity=${velocityBefore.toFixed(3)}→${velocityAfter.toFixed(3)}`],
      continuity: continuous ? 'continuous' : 'gap_nearby', interpolated: false,
      accepted: rejectionReason === null, rejectionReason })
  }
  return output
}

function positionMethod(samples: readonly GaitSignalSample[], method: GaitEventMethod, feature: GaitFeatureId,
  direction: 1 | -1, sideKnown: boolean, velocity = false, motionState = false): GaitEventExperimentResult {
  const candidates: ResearchGaitEvent[] = []
  for (const side of ['left', 'right'] as const) {
    const series = seriesFor(samples, feature, side, direction)
    const label = sideKnown ? side : 'UNKNOWN'
    candidates.push(...extrema(series, label, 'IC', 'max', velocity, motionState))
    candidates.push(...extrema(series, label, 'TO', 'min', velocity, motionState))
  }
  candidates.sort((a, b) => a.time - b.time || a.eventType.localeCompare(b.eventType))
  const events = candidates.filter(candidate => candidate.accepted)
  return { method, candidates, events, status: events.length >= 2 ? 'research_candidate' : candidates.length ? 'needs_review' : 'unmeasurable',
    reason: events.length >= 2 ? '实验候选仅表示二维运动相位，不等同于压力板足地真值。' : '连续、突出且可复核的候选不足。',
    parameters: { adaptiveProminence: true, windowSeconds: .45, direction, sideKnown, velocity, motionState } }
}

function fuse(results: readonly GaitEventExperimentResult[]): GaitEventExperimentResult {
  const candidates = results.flatMap(result => result.events.map(event => ({ ...event,
    evidence: [`method=${result.method}`, ...event.evidence], sourceMethod: result.method }))).sort((a, b) => a.time - b.time)
  const events: ResearchGaitEvent[] = []
  const pending = candidates.slice()
  while (pending.length) {
    const seed = pending.shift()!
    const group = [seed]
    for (let index = pending.length - 1; index >= 0; index--) {
      const candidate = pending[index]
      if (Math.abs(candidate.time - seed.time) <= .10 && candidate.eventType === seed.eventType && candidate.side === seed.side) {
        group.push(candidate); pending.splice(index, 1)
      }
    }
    const methodVotes = new Set(group.map(event => event.sourceMethod)).size
    const accepted = methodVotes >= 2
    events.push({ ...seed, time: group.reduce((sum, event) => sum + event.time, 0) / group.length,
      sourceFrame: group[Math.floor(group.length / 2)].sourceFrame,
      quality: group.reduce((sum, event) => sum + event.quality, 0) / group.length,
      evidence: [...new Set(group.flatMap(event => event.evidence)),
        `fusion_times=${group.map(event => event.time.toFixed(6)).join('|')}`,
        `fusion_frames=${group.map(event => event.sourceFrame).join('|')}`], accepted,
      rejectionReason: accepted ? null : '仅一个信号支持候选',
      continuity: group.every(event => event.continuity === 'continuous') ? 'continuous' : 'gap_nearby' })
  }
  const accepted = events.filter(event => event.accepted)
  return { method: 'C6_multi_signal', candidates: events, events: accepted,
    status: accepted.length >= 2 ? 'research_candidate' : events.length ? 'needs_review' : 'unmeasurable',
    reason: accepted.length >= 2 ? '至少两个独立二维信号在 100 ms 开发窗口内一致；仍不是接触真值。' : '多信号一致候选不足。',
    parameters: { fusionWindowSeconds: .10, minimumVotes: 2 } }
}

export function detectResearchEvents(samples: readonly GaitSignalSample[], method: Exclude<GaitEventMethod, 'C0_production'>,
  direction: 1 | -1, sideKnown = true): GaitEventExperimentResult {
  if (method === 'C1_heel_position') return positionMethod(samples, method, 'F1_heel_x', direction, sideKnown)
  if (method === 'C2_toe_position') return positionMethod(samples, method, 'F2_toe_x', direction, sideKnown)
  if (method === 'C3_ankle_position') return positionMethod(samples, method, 'F3_ankle_x', direction, sideKnown)
  if (method === 'C4_position_velocity') return positionMethod(samples, method, 'F3_ankle_x', direction, sideKnown, true)
  if (method === 'C5_motion_state') return positionMethod(samples, method, 'F3_ankle_x', direction, sideKnown, true, true)
  return fuse([
    positionMethod(samples, 'C1_heel_position', 'F1_heel_x', direction, sideKnown),
    positionMethod(samples, 'C2_toe_position', 'F2_toe_x', direction, sideKnown),
    positionMethod(samples, 'C4_position_velocity', 'F3_ankle_x', direction, sideKnown, true),
    positionMethod(samples, 'C5_motion_state', 'F3_ankle_x', direction, sideKnown, true, true),
  ])
}

export function productionEventBaseline(analysis: VideoAnalysis, start: number, end: number, direction: 1 | -1): GaitEventExperimentResult {
  const evidence = detectContacts(analysis, start, end, direction)
  const events = evidence.events.map(event => ({ time: event.timestamp, sourceFrame: event.sourceFrame,
    eventType: event.eventType === 'initial_contact' ? 'IC' as const : 'UNKNOWN' as const,
    side: event.identity === 'UNKNOWN' ? 'UNKNOWN' as const : event.side,
    quality: event.confidence === 'A' ? 1 : .7,
    evidence: [evidence.path ?? 'production', event.issue ?? ''], continuity: 'continuous' as const,
    interpolated: false, accepted: evidence.grade !== 'C', rejectionReason: evidence.grade === 'C' ? evidence.reason : null }))
  return { method: 'C0_production', candidates: events, events: events.filter(event => event.accepted),
    status: evidence.grade === 'C' ? (events.length ? 'needs_review' : 'unmeasurable') : 'research_candidate',
    reason: evidence.reason || '当前生产算法基线；并非独立足地真值。',
    parameters: { protocol: 'gait-auto.3', direction } }
}
