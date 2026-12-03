import type { Id } from '../catalog/demoScoringProfile'
import type { ResearchGaitEvent } from './gaitEventResearch'
import type { RhythmEstimate } from './rhythmResearch'

export interface MetricDependency {
  metric: Extract<Id, 'M01' | 'M02' | 'M03' | 'M04' | 'M05' | 'M06' | 'M07' | 'M08' | 'M09' | 'M10'>
  requiredPoints: readonly string[]
  preciseEvents: 'required' | 'optional' | 'not_required'
  sideLabels: 'required' | 'optional' | 'not_required'
  distanceMeters: 'required' | 'optional' | 'not_required'
  walkingDirection: 'required' | 'optional' | 'not_required'
  calibration: 'required' | 'optional' | 'not_required'
  minimumDuration: string
  minimumEvents: number
  technicalAlternative: string | null
  nonReplaceableRequirement: string
}

export const metricDependencyMatrix: readonly MetricDependency[] = [
  { metric: 'M01', requiredPoints: ['躯干参考点'], preciseEvents: 'not_required', sideLabels: 'not_required', distanceMeters: 'required', walkingDirection: 'optional', calibration: 'required', minimumDuration: '跨越两条实测线', minimumEvents: 2, technicalAlternative: '人工标记躯干过线时刻', nonReplaceableRequirement: '实测距离与同一参考点过线' },
  { metric: 'M02', requiredPoints: ['双侧踝/跟/趾或身份不变双足信号'], preciseEvents: 'optional', sideLabels: 'optional', distanceMeters: 'not_required', walkingDirection: 'not_required', calibration: 'not_required', minimumDuration: '至少 3 个稳定间隔', minimumEvents: 4, technicalAlternative: '明确标注的节律估计', nonReplaceableRequirement: '连续真实行走及足够时间分辨率' },
  { metric: 'M03', requiredPoints: ['连续步事件'], preciseEvents: 'required', sideLabels: 'optional', distanceMeters: 'required', walkingDirection: 'required', calibration: 'required', minimumDuration: '首末有效事件之间', minimumEvents: 2, technicalAlternative: null, nonReplaceableRequirement: '首末事件间实测米数，不能由像素臆造' },
  { metric: 'M04', requiredPoints: ['连续真实步事件'], preciseEvents: 'required', sideLabels: 'optional', distanceMeters: 'not_required', walkingDirection: 'optional', calibration: 'not_required', minimumDuration: '至少 2 个步时间隔', minimumEvents: 3, technicalAlternative: '无侧别但连续真实接触事件', nonReplaceableRequirement: '不能用平均节律替代逐步间隔' },
  { metric: 'M05', requiredPoints: ['连续真实步事件'], preciseEvents: 'required', sideLabels: 'required', distanceMeters: 'not_required', walkingDirection: 'optional', calibration: 'not_required', minimumDuration: '双侧均有可计算间隔', minimumEvents: 4, technicalAlternative: null, nonReplaceableRequirement: '全段一致的左右分组；中途侧别交换会破坏结果' },
  { metric: 'M06', requiredPoints: ['近侧髋/膝/踝'], preciseEvents: 'not_required', sideLabels: 'required', distanceMeters: 'not_required', walkingDirection: 'not_required', calibration: 'optional', minimumDuration: '至少一个完整屈伸周期', minimumEvents: 0, technicalAlternative: '人工选择有效周期', nonReplaceableRequirement: '近侧关节持续可见' },
  { metric: 'M07', requiredPoints: ['近侧肩/髋/膝'], preciseEvents: 'not_required', sideLabels: 'required', distanceMeters: 'not_required', walkingDirection: 'not_required', calibration: 'optional', minimumDuration: '至少一个完整屈伸周期', minimumEvents: 0, technicalAlternative: '人工选择有效周期', nonReplaceableRequirement: '近侧关节持续可见' },
  { metric: 'M08', requiredPoints: ['双肩/双髋'], preciseEvents: 'not_required', sideLabels: 'not_required', distanceMeters: 'not_required', walkingDirection: 'not_required', calibration: 'optional', minimumDuration: '有效行走区间', minimumEvents: 0, technicalAlternative: null, nonReplaceableRequirement: '躯干投影与机位定义一致' },
  { metric: 'M09', requiredPoints: ['双肩/双髋'], preciseEvents: 'not_required', sideLabels: 'not_required', distanceMeters: 'not_required', walkingDirection: 'not_required', calibration: 'optional', minimumDuration: '正面有效行走区间', minimumEvents: 0, technicalAlternative: null, nonReplaceableRequirement: '正面机位与躯干持续可见' },
  { metric: 'M10', requiredPoints: ['近侧踝/跟/趾及尺度参考'], preciseEvents: 'not_required', sideLabels: 'required', distanceMeters: 'not_required', walkingDirection: 'not_required', calibration: 'required', minimumDuration: '至少一个摆动期', minimumEvents: 0, technicalAlternative: '明确标注为二维代理值', nonReplaceableRequirement: '足部可见与有效尺度参考' },
] as const

export interface ExperimentalMetricReading {
  metric: 'M02' | 'M03' | 'M04' | 'M05'
  value: number | null
  unit: 'steps/min' | 'm' | '%'
  status: 'research_candidate' | 'needs_review' | 'unmeasurable'
  method: 'precise_events' | 'side_independent_events' | 'rhythm_estimate' | 'none'
  confidence: number | null
  conditions: string[]
  failureReason: string | null
  eventCount: number
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

export function computeExperimentalGaitMetric(metric: ExperimentalMetricReading['metric'],
  input: { events: readonly ResearchGaitEvent[]; rhythm?: RhythmEstimate | null; distanceMeters?: number | null }): ExperimentalMetricReading {
  const events = input.events.filter(event => event.accepted && event.eventType === 'IC').sort((a, b) => a.time - b.time)
  const intervals = events.slice(1).map((event, index) => event.time - events[index].time)
  const validIntervals = intervals.every(interval => Number.isFinite(interval) && interval > .15 && interval < 3)
  const base = { metric, value: null, unit: metric === 'M02' ? 'steps/min' as const : metric === 'M03' ? 'm' as const : '%' as const,
    status: 'unmeasurable' as const, method: 'none' as const, confidence: null, conditions: [] as string[], failureReason: null as string | null,
    eventCount: events.length }
  if (metric === 'M02' && input.rhythm?.cadenceStepsPerMinute !== null && input.rhythm?.cadenceStepsPerMinute !== undefined) {
    return { ...base, value: input.rhythm.cadenceStepsPerMinute,
      status: input.rhythm.evidenceLevel === 'needs_review' ? 'needs_review' : 'research_candidate', method: 'rhythm_estimate',
      confidence: input.rhythm.confidence, conditions: ['节律估计与精确足地事件分开报告'], failureReason: null }
  }
  if (events.length < 2 || !validIntervals) return { ...base, failureReason: '连续有效事件不足或事件时间顺序异常。' }
  if (metric === 'M02') return { ...base, value: 60 / mean(intervals), status: 'research_candidate',
    method: events.some(event => event.side === 'UNKNOWN') ? 'side_independent_events' : 'precise_events',
    confidence: mean(events.map(event => event.quality)), conditions: ['候选事件尚无独立接触真值验证'], failureReason: null }
  if (metric === 'M03') {
    const distance = input.distanceMeters
    if (distance === null || distance === undefined || !Number.isFinite(distance) || distance <= 0) {
      return { ...base, failureReason: '缺少首末有效事件之间的实测米数；不以像素距离代替。' }
    }
    return { ...base, value: distance / intervals.length, status: 'research_candidate', method: 'precise_events',
      confidence: mean(events.map(event => event.quality)), conditions: ['距离输入与事件区间必须对应'], failureReason: null }
  }
  if (metric === 'M04') {
    if (intervals.length < 2) return { ...base, failureReason: '步时变异至少需要三个连续事件。' }
    const average = mean(intervals)
    const variance = intervals.reduce((sum, interval) => sum + (interval - average) ** 2, 0) / (intervals.length - 1)
    return { ...base, value: 100 * Math.sqrt(variance) / average, status: 'research_candidate',
      method: events.some(event => event.side === 'UNKNOWN') ? 'side_independent_events' : 'precise_events',
      confidence: mean(events.map(event => event.quality)), conditions: ['使用逐步时间间隔，不以平均节律替代'], failureReason: null }
  }
  if (events.some(event => event.side === 'UNKNOWN')) return { ...base, failureReason: 'M05 需要全段一致的左右分组；存在 UNKNOWN 侧别。' }
  const grouped = (['left', 'right'] as const).map(side => intervals.filter((_, index) => events[index + 1].side === side))
  if (grouped.some(group => !group.length)) return { ...base, failureReason: '左右两侧均需至少一个可计算步时间隔。' }
  const sideMeans = grouped.map(mean)
  return { ...base, value: 200 * Math.abs(sideMeans[0] - sideMeans[1]) / (sideMeans[0] + sideMeans[1]),
    status: 'research_candidate', method: 'precise_events', confidence: mean(events.map(event => event.quality)),
    conditions: ['左右分组在完整区间内保持一致'], failureReason: null }
}
