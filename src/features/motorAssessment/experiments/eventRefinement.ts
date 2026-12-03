import { detectResearchEvents, type GaitEventExperimentResult, type ResearchGaitEvent } from './gaitEventResearch'
import type { GaitSignalSample, GaitSide } from './gaitSignals'
import type { RhythmEstimate } from './rhythmResearch'

export type EventRefinementMethod = 'C7_prominence' | 'C8_phase_cluster' | 'C9_adaptive_interval' |
  'C10_motion_transition' | 'C11_evidence_score' | 'C12_selected_combination'

export interface ScoredResearchEvent extends ResearchGaitEvent {
  score: number | null
  refinementEvidence: string[]
}

export interface EventRefinementResult {
  method: EventRefinementMethod
  rawCandidates: ResearchGaitEvent[]
  events: ScoredResearchEvent[]
  rejected: ScoredResearchEvent[]
  parameters: Record<string, number | string | boolean | null>
  reason: string
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

function evidenceNumber(event: ResearchGaitEvent, key: string) {
  const match = event.evidence.map(item => item.match(new RegExp(`${key}=(-?[0-9.]+)`))).find(Boolean)
  return match ? Number(match[1]) : null
}

function scoreBase(event: ResearchGaitEvent): ScoredResearchEvent {
  return { ...event, score: null, refinementEvidence: [] }
}

function reject(event: ScoredResearchEvent, reason: string): ScoredResearchEvent {
  return { ...event, accepted: false, rejectionReason: reason, refinementEvidence: [...event.refinementEvidence, reason] }
}

function lastMatching(events: readonly ScoredResearchEvent[], predicate: (event: ScoredResearchEvent) => boolean) {
  for (let index = events.length - 1; index >= 0; index--) if (predicate(events[index])) return events[index]
  return undefined
}

function prominence(events: readonly ScoredResearchEvent[]) {
  return events.map(event => {
    const value = evidenceNumber(event, 'prominence'), threshold = evidenceNumber(event, 'threshold')
    const ratio = value !== null && threshold !== null && threshold > 0 ? value / threshold : event.quality
    return ratio >= 1.15 ? { ...event, score: clamp(ratio / 2), refinementEvidence: [...event.refinementEvidence, `prominenceRatio=${ratio.toFixed(3)}`] }
      : reject({ ...event, score: clamp(ratio / 2) }, `局部幅度比 ${ratio.toFixed(3)} 低于开发参数 1.15`)
  })
}

export function clusterSamePhase(events: readonly ScoredResearchEvent[], windowSeconds = .18) {
  const sorted = events.slice().sort((a, b) => a.time - b.time)
  const output: ScoredResearchEvent[] = [], rejected: ScoredResearchEvent[] = []
  for (const event of sorted) {
    const prior = lastMatching(output, candidate => candidate.eventType === event.eventType && candidate.side === event.side &&
      event.time - candidate.time <= windowSeconds)
    if (!prior) { output.push(event); continue }
    const keepEvent = (event.score ?? event.quality) > (prior.score ?? prior.quality)
    if (keepEvent) {
      output.splice(output.indexOf(prior), 1, event)
      rejected.push(reject(prior, `与 ${event.time.toFixed(3)} s 同相位聚类去重`))
    } else rejected.push(reject(event, `与 ${prior.time.toFixed(3)} s 同相位聚类去重`))
  }
  return { events: output.sort((a, b) => a.time - b.time), rejected }
}

function adaptiveInterval(events: readonly ScoredResearchEvent[], rhythm: RhythmEstimate | null) {
  if (!rhythm?.cadenceStepsPerMinute || rhythm.cadenceStepsPerMinute <= 0) return { events: events.slice(), rejected: [] as ScoredResearchEvent[], minimumSameSideSeconds: null }
  const sameSidePeriod = 120 / rhythm.cadenceStepsPerMinute
  const minimumSameSideSeconds = sameSidePeriod * .42
  const output: ScoredResearchEvent[] = [], rejected: ScoredResearchEvent[] = []
  for (const event of events.slice().sort((a, b) => a.time - b.time)) {
    const prior = lastMatching(output, candidate => candidate.eventType === event.eventType && candidate.side === event.side)
    if (prior && event.time - prior.time < minimumSameSideSeconds) {
      const keepEvent = (event.score ?? event.quality) > (prior.score ?? prior.quality)
      if (keepEvent) { output.splice(output.indexOf(prior), 1, event); rejected.push(reject(prior, '局部节律约束下的同侧重复候选')) }
      else rejected.push(reject(event, '局部节律约束下的同侧重复候选'))
    } else output.push(event)
  }
  return { events: output.sort((a, b) => a.time - b.time), rejected, minimumSameSideSeconds }
}

function sideSample(sample: GaitSignalSample, side: GaitSide) {
  return sample[side]
}

function transition(events: readonly ScoredResearchEvent[], samples: readonly GaitSignalSample[], direction: 1 | -1) {
  return events.map(event => {
    if (event.side === 'UNKNOWN') return reject(event, '侧别未知，无法核对局部足部状态转换')
    const index = samples.reduce((best, sample, current) => Math.abs(sample.time - event.time) < Math.abs(samples[best].time - event.time) ? current : best, 0)
    const before = samples.slice(Math.max(0, index - 4), index).map(sample => sideSample(sample, event.side as GaitSide).footVelocityX).filter((value): value is number => value !== null)
    const after = samples.slice(index + 1, Math.min(samples.length, index + 5)).map(sample => sideSample(sample, event.side as GaitSide).footVelocityX).filter((value): value is number => value !== null)
    if (!before.length || !after.length) return reject(event, '候选附近缺少连续速度样本')
    const beforeVelocity = direction * before.reduce((sum, value) => sum + value, 0) / before.length
    const afterVelocity = direction * after.reduce((sum, value) => sum + value, 0) / after.length
    const expected = event.eventType === 'IC' ? beforeVelocity > 0 && afterVelocity < 0 : beforeVelocity < 0 && afterVelocity > 0
    const evidence = `state=${beforeVelocity.toFixed(3)}→${afterVelocity.toFixed(3)}`
    return expected ? { ...event, refinementEvidence: [...event.refinementEvidence, evidence] }
      : reject({ ...event, refinementEvidence: [...event.refinementEvidence, evidence] }, `${event.eventType} 局部运动状态转换不符`)
  })
}

function evidenceScore(events: readonly ScoredResearchEvent[], samples: readonly GaitSignalSample[]) {
  return events.map(event => {
    const sample = samples.reduce((best, value, current) => Math.abs(value.time - event.time) < Math.abs(samples[best].time - event.time) ? current : best, 0)
    const sideQuality = event.side === 'UNKNOWN' ? 0 : samples[sample][event.side].quality ?? 0
    const methods = new Set(event.evidence.flatMap(value => value.startsWith('method=') ? [value.slice(7)] : [])).size
    const continuity = event.continuity === 'continuous' ? 1 : 0
    const localState = event.refinementEvidence.some(value => value.startsWith('state=')) ? 1 : 0
    const score = clamp(.35 * event.quality + .25 * sideQuality + .2 * Math.min(1, methods / 2) + .1 * continuity + .1 * localState)
    const scored = { ...event, score, refinementEvidence: [...event.refinementEvidence, `eventScore=${score.toFixed(3)}`] }
    return score >= .58 ? scored : reject(scored, `综合事件分 ${score.toFixed(3)} 低于开发参数 0.58`)
  })
}

function finalize(method: EventRefinementMethod, rawCandidates: ResearchGaitEvent[], processed: ScoredResearchEvent[], rejected: ScoredResearchEvent[], parameters: EventRefinementResult['parameters']): EventRefinementResult {
  const events = processed.filter(event => event.accepted)
  const allRejected = [...rejected, ...processed.filter(event => !event.accepted)]
  return { method, rawCandidates, events, rejected: allRejected, parameters,
    reason: events.length ? '保留原始 C6 候选，并对最终事件记录逐项筛选依据；仍是开发研究候选。' : '改进约束后没有足够事件，保留不可测结果。' }
}

export function refineResearchEvents(samples: readonly GaitSignalSample[], direction: 1 | -1,
  rhythm: RhythmEstimate | null, method: EventRefinementMethod): EventRefinementResult {
  const baseline: GaitEventExperimentResult = detectResearchEvents(samples, 'C6_multi_signal', direction)
  const raw = baseline.candidates.map(scoreBase), accepted = baseline.events.map(scoreBase)
  if (method === 'C7_prominence') return finalize(method, baseline.candidates, prominence(accepted), [], { prominenceRatio: 1.15 })
  const afterProminence = prominence(accepted)
  const c8 = clusterSamePhase(method === 'C8_phase_cluster' ? accepted : afterProminence)
  if (method === 'C8_phase_cluster') return finalize(method, baseline.candidates, c8.events, c8.rejected, { clusterWindowSeconds: .18 })
  const c9 = adaptiveInterval(method === 'C9_adaptive_interval' ? accepted : c8.events, rhythm)
  if (method === 'C9_adaptive_interval') return finalize(method, baseline.candidates, c9.events, c9.rejected, { minimumSameSideSeconds: c9.minimumSameSideSeconds })
  const c10 = transition(method === 'C10_motion_transition' ? accepted : c9.events, samples, direction)
  if (method === 'C10_motion_transition') return finalize(method, baseline.candidates, c10, [], { stateWindowFrames: 4 })
  const c11 = evidenceScore(method === 'C11_evidence_score' ? accepted : c10, samples)
  if (method === 'C11_evidence_score') return finalize(method, baseline.candidates, c11, [], { minimumScore: .58 })
  return finalize(method, baseline.candidates, c11, [...c8.rejected, ...c9.rejected], {
    prominenceRatio: 1.15, clusterWindowSeconds: .18, minimumSameSideSeconds: c9.minimumSameSideSeconds,
    stateWindowFrames: 4, minimumScore: .58,
  })
}
