import { separationRhythm } from '../catalog/walkingRhythm'
import type { AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import type { GaitFeatureId, GaitSignalSample, TimedSignalValue } from './gaitSignals'
import { contiguousSignalRuns, featureSeries } from './gaitSignals'

export type RhythmMethod = 'R0_production' | 'R1_adaptive_peaks' | 'R2_autocorrelation' | 'R3_dft' |
  'R4_multi_signal_consistency' | 'R5_fusion'
export type RhythmEvidenceLevel = 'precise_event' | 'validated_technical' | 'research_candidate' | 'needs_review' | 'unmeasurable'

export interface RhythmEstimate {
  method: RhythmMethod
  cadenceStepsPerMinute: number | null
  periodSeconds: number | null
  evidenceLevel: RhythmEvidenceLevel
  confidence: number | null
  sourceTimes: number[]
  reason: string
  harmonicAmbiguity: boolean
  resampling: null | { rateHz: number; method: 'linear_within_continuous_run'; sourceStart: number; sourceEnd: number; sourcePoints: number }
  parameters: Readonly<Record<string, string | number | boolean>>
}

export const researchMedian = (values: readonly number[]) => {
  if (!values.length) return Number.NaN
  const sorted = values.slice().sort((a, b) => a - b)
  const upper = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[upper] : (sorted[upper - 1] + sorted[upper]) / 2
}
const median = researchMedian
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

function longestUsableRun(samples: readonly GaitSignalSample[], feature: GaitFeatureId) {
  return contiguousSignalRuns(featureSeries(samples, feature), .15).sort((a, b) => {
    const duration = (run: TimedSignalValue[]) => run.length > 1 ? run.at(-1)!.time - run[0].time : 0
    return duration(b) - duration(a)
  })[0] ?? []
}

function resample(run: readonly TimedSignalValue[]) {
  if (run.length < 8 || run.at(-1)!.time - run[0].time < 1.5) return null
  const sourceIntervals = run.slice(1).map((sample, index) => sample.time - run[index].time).filter(value => value > 0)
  const sourceRate = 1 / median(sourceIntervals)
  if (!Number.isFinite(sourceRate) || sourceRate < 8) return null
  const rateHz = Math.min(60, Math.max(20, Math.round(sourceRate)))
  const step = 1 / rateHz, times: number[] = [], values: number[] = []
  let source = 0
  for (let time = run[0].time; time <= run.at(-1)!.time + 1e-9; time += step) {
    while (source + 1 < run.length && run[source + 1].time < time) source++
    if (source + 1 >= run.length) break
    const left = run[source], right = run[source + 1]
    if (right.time - left.time > .15) continue
    const fraction = (time - left.time) / (right.time - left.time)
    times.push(time)
    values.push(left.value + (right.value - left.value) * fraction)
  }
  return values.length >= 30 ? { times, values, rateHz,
    metadata: { rateHz, method: 'linear_within_continuous_run' as const, sourceStart: run[0].time,
      sourceEnd: run.at(-1)!.time, sourcePoints: run.length } } : null
}

function peakEstimate(samples: readonly GaitSignalSample[], feature: GaitFeatureId): RhythmEstimate {
  const run = longestUsableRun(samples, feature)
  const values = run.map(sample => sample.value)
  if (run.length < 8) return unavailable('R1_adaptive_peaks', '没有足够长的连续实测信号。')
  const sorted = values.slice().sort((a, b) => a - b)
  const range = sorted[Math.floor(sorted.length * .9)] - sorted[Math.floor(sorted.length * .1)]
  const prominence = Math.max(.035, range * .3)
  const peaks: TimedSignalValue[] = []
  for (let index = 1; index < run.length - 1; index++) {
    const current = run[index]
    if (current.value < run[index - 1].value || current.value <= run[index + 1].value) continue
    let left = index, right = index
    while (left > 0 && current.time - run[left - 1].time < .45) left--
    while (right + 1 < run.length && run[right + 1].time - current.time < .45) right++
    if (current.value - Math.min(...run.slice(left, index + 1).map(value => value.value)) < prominence ||
      current.value - Math.min(...run.slice(index, right + 1).map(value => value.value)) < prominence) continue
    if (peaks.length && current.time - peaks.at(-1)!.time < .24) {
      if (current.value > peaks.at(-1)!.value) peaks[peaks.length - 1] = current
    } else peaks.push(current)
  }
  if (peaks.length < 4) return unavailable('R1_adaptive_peaks', '连续突出峰不足四次。', { prominence })
  const intervals = peaks.slice(1).map((peak, index) => peak.time - peaks[index].time)
  const typical = median(intervals)
  const valid = intervals.filter(interval => interval >= typical * .65 && interval <= typical * 1.5 && interval >= .24 && interval <= 1.6)
  if (valid.length < intervals.length * .75) return unavailable('R1_adaptive_peaks', '峰间隔不稳定，不能输出节律。', { prominence })
  const period = median(valid)
  return { method: 'R1_adaptive_peaks', cadenceStepsPerMinute: 60 / period, periodSeconds: period,
    evidenceLevel: 'research_candidate', confidence: Math.max(0, Math.min(1, valid.length / intervals.length)),
    sourceTimes: peaks.map(peak => peak.time), reason: '身份不变的双足分离峰；不是精确足地时刻。', harmonicAmbiguity: false,
    resampling: null, parameters: { feature, prominence, minimumPeaks: 4 } }
}

function autocorrelation(samples: readonly GaitSignalSample[], feature: GaitFeatureId): RhythmEstimate {
  const uniform = resample(longestUsableRun(samples, feature))
  if (!uniform) return unavailable('R2_autocorrelation', '连续实测信号不足，未进行跨间断重采样。')
  const centered = uniform.values.map(value => value - mean(uniform.values))
  const energy = centered.reduce((sum, value) => sum + value * value, 0)
  if (energy < 1e-6) return unavailable('R2_autocorrelation', '信号变化幅度不足。')
  const candidates: { lag: number; score: number }[] = []
  for (let lag = Math.ceil(uniform.rateHz * .24); lag <= Math.min(centered.length / 2, uniform.rateHz * 1.6); lag++) {
    let numerator = 0, left = 0, right = 0
    for (let index = 0; index + lag < centered.length; index++) {
      numerator += centered[index] * centered[index + lag]
      left += centered[index] ** 2
      right += centered[index + lag] ** 2
    }
    const score = numerator / Math.sqrt(left * right)
    candidates.push({ lag, score })
  }
  const localPeaks = candidates.filter((candidate, index) => index > 0 && index < candidates.length - 1 &&
    candidate.score >= candidates[index - 1].score && candidate.score > candidates[index + 1].score)
  const best = localPeaks.slice().sort((a, b) => b.score - a.score)[0]
  if (!best || best.score < .28) return unavailable('R2_autocorrelation', '自相关局部周期峰证据不足。', { bestCorrelation: best?.score ?? -1 })
  // Absolute foot-separation signals can contain both a step-period peak and its full-gait-cycle multiple.
  // Select the earliest strong local peak, rather than blindly doubling or halving every result.
  const strong = localPeaks.filter(candidate => candidate.score >= Math.max(.28, best.score * .72)).sort((a, b) => a.lag - b.lag)
  const selected = strong[0] ?? best
  const harmonic = localPeaks.find(candidate => candidate.lag > selected.lag &&
    Math.abs(candidate.lag - selected.lag * 2) <= 1 && candidate.score >= selected.score * .82)
  const subharmonic = localPeaks.find(candidate => candidate.lag < selected.lag &&
    Math.abs(candidate.lag * 2 - selected.lag) <= 1 && candidate.score >= selected.score * .82)
  const ambiguity = !!harmonic || !!subharmonic
  const period = selected.lag / uniform.rateHz
  return { method: 'R2_autocorrelation', cadenceStepsPerMinute: 60 / period, periodSeconds: period,
    evidenceLevel: ambiguity ? 'needs_review' : 'research_candidate', confidence: selected.score,
    sourceTimes: uniform.times, reason: ambiguity ? '主周期与二倍/半倍周期接近，需复核步与完整步态周期混淆。' : '连续区间内身份不变信号的自相关周期。',
    harmonicAmbiguity: ambiguity, resampling: uniform.metadata,
    parameters: { feature, minimumLagSeconds: .24, maximumLagSeconds: 1.6, minimumCorrelation: .28,
      localPeakSelection: 'earliest_peak_at_72_percent_of_best', selectedLag: selected.lag, strongestLag: best.lag } }
}

function dft(samples: readonly GaitSignalSample[], feature: GaitFeatureId): RhythmEstimate {
  const uniform = resample(longestUsableRun(samples, feature))
  if (!uniform) return unavailable('R3_dft', '连续实测信号不足，未进行跨间断频谱分析。')
  const centered = uniform.values.map(value => value - mean(uniform.values))
  const candidates: { frequency: number; power: number }[] = []
  const duration = uniform.times.at(-1)! - uniform.times[0]
  const bin = 1 / duration
  for (let frequency = Math.max(.55, bin); frequency <= 4; frequency += bin) {
    let re = 0, im = 0
    centered.forEach((value, index) => {
      const phase = 2 * Math.PI * frequency * index / uniform.rateHz
      re += value * Math.cos(phase); im -= value * Math.sin(phase)
    })
    candidates.push({ frequency, power: re * re + im * im })
  }
  const best = candidates.sort((a, b) => b.power - a.power)[0]
  const total = candidates.reduce((sum, candidate) => sum + candidate.power, 0)
  if (!best || best.power / Math.max(total, 1e-9) < .08) return unavailable('R3_dft', '频谱主峰不足。')
  const half = candidates.reduce((nearest, candidate) => Math.abs(candidate.frequency - best.frequency / 2) < Math.abs(nearest.frequency - best.frequency / 2) ? candidate : nearest)
  const ambiguity = best.frequency > 1.2 && half.power >= best.power * .35
  const selected = ambiguity ? half : best
  return { method: 'R3_dft', cadenceStepsPerMinute: selected.frequency * 60, periodSeconds: 1 / selected.frequency,
    evidenceLevel: ambiguity ? 'needs_review' : 'research_candidate', confidence: selected.power / Math.max(total, 1e-9),
    sourceTimes: uniform.times, reason: ambiguity ? '检测到可能的二次谐波，已保守选择半频并要求复核。' : '连续区间内身份不变信号的频谱主峰。',
    harmonicAmbiguity: ambiguity, resampling: uniform.metadata,
    parameters: { feature, minimumHz: .55, maximumHz: 4, minimumPowerShare: .08 } }
}

function combine(method: 'R4_multi_signal_consistency' | 'R5_fusion', estimates: RhythmEstimate[]): RhythmEstimate {
  const usable = estimates.filter((estimate): estimate is RhythmEstimate & { cadenceStepsPerMinute: number } =>
    estimate.cadenceStepsPerMinute !== null && estimate.evidenceLevel !== 'unmeasurable')
  if (usable.length < 2) return unavailable(method, '可比较的独立节律信号不足两个。')
  const values = usable.map(estimate => estimate.cadenceStepsPerMinute)
  const center = median(values)
  const consistent = values.filter(value => Math.abs(value - center) / center <= .12)
  if (consistent.length < 2) return unavailable(method, '不同信号的节律估计相差超过 12%。', { estimates: values.join(',') })
  const cadence = method === 'R5_fusion' ? median(consistent) : mean(consistent)
  const ambiguity = usable.some(estimate => estimate.harmonicAmbiguity)
  return { method, cadenceStepsPerMinute: cadence, periodSeconds: 60 / cadence,
    evidenceLevel: ambiguity ? 'needs_review' : 'research_candidate', confidence: consistent.length / usable.length,
    sourceTimes: [...new Set(usable.flatMap(estimate => estimate.sourceTimes))].sort((a, b) => a - b),
    reason: `${consistent.length} 个身份不变信号在 12% 开发容差内一致；一致性不等同于独立真值。`,
    harmonicAmbiguity: ambiguity, resampling: null,
    parameters: { consistencyTolerance: .12, inputs: usable.map(estimate => estimate.method).join(',') } }
}

function unavailable(method: RhythmMethod, reason: string, parameters: Readonly<Record<string, string | number | boolean>> = {}): RhythmEstimate {
  return { method, cadenceStepsPerMinute: null, periodSeconds: null, evidenceLevel: 'unmeasurable', confidence: null,
    sourceTimes: [], reason, harmonicAmbiguity: false, resampling: null, parameters }
}

export function estimateResearchRhythm(samples: readonly GaitSignalSample[], method: Exclude<RhythmMethod, 'R0_production'>): RhythmEstimate {
  if (method === 'R1_adaptive_peaks') return peakEstimate(samples, 'F7_horizontal_separation')
  if (method === 'R2_autocorrelation') return autocorrelation(samples, 'F9_combined')
  if (method === 'R3_dft') return dft(samples, 'F9_combined')
  const inputs = [peakEstimate(samples, 'F7_horizontal_separation'), autocorrelation(samples, 'F7_horizontal_separation'),
    autocorrelation(samples, 'F8_foot_distance_2d'), dft(samples, 'F9_combined')]
  return combine(method, inputs)
}

export function productionRhythmBaseline(frames: AnalyzedFrame[], width: number, height: number, fps: number): RhythmEstimate {
  const result = separationRhythm(frames, width, height, fps)
  if (!result || result.times.length < 2) return unavailable('R0_production', '当前生产分合峰链路没有形成连续节律。')
  const intervals = result.times.slice(1).map((time, index) => time - result.times[index])
  const period = mean(intervals)
  return { method: 'R0_production', cadenceStepsPerMinute: 60 / period, periodSeconds: period,
    evidenceLevel: 'research_candidate', confidence: null, sourceTimes: result.times,
    reason: '当前生产 B 级技术估计；双足分合峰不是精确足地时刻。', harmonicAmbiguity: false, resampling: null,
    parameters: { protocol: 'gait-auto.3', filledSamples: result.filledTimes.length } }
}
