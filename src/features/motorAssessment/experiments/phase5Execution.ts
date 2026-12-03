import type { Id } from '../catalog/demoScoringProfile'
import { requiredPoints } from '../catalog/metricPoints'
import { reviewMetric, type Mark } from '../catalog/videoMetrics'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'
import { inspectMetricQuality } from './qualityRecovery'
import { assessWalkingDirection } from './walkingDirectionResearch'
import { extractGaitSignals } from './gaitSignals'
import { productionRhythmBaseline, estimateResearchRhythm, type RhythmEstimate } from './rhythmResearch'
import { productionEventBaseline, type ResearchGaitEvent } from './gaitEventResearch'
import { refineResearchEvents } from './eventRefinement'
import { measureM01, measureM10Proxy, measurePhase4GaitMetric } from './metricExecutionResearch'

export type Phase5FailureCode = 'F01' | 'F02' | 'F03' | 'F04' | 'F05' | 'F06' | 'F07' |
  'F08' | 'F09' | 'F10' | 'F11' | 'F12' | 'F13' | 'F14'
export type Phase5Scheme = 'A0_production' | 'A1_metric_quality' | 'A2_local_soft_interval' |
  'A3_auto_interval' | 'A4_adaptive_metric' | 'A5_user_confirmed'
export type Phase5ResultStatus = 'research_candidate' | 'needs_review' | 'unmeasurable' | 'not_applicable'

export const phase5FailureLabels: Record<Phase5FailureCode, string> = {
  F01: '视频无法解码', F02: '未识别到人体', F03: '指标必要关键点不足', F04: '左右身份无法确认',
  F05: '动作协议不匹配', F06: '自动动作区间识别失败', F07: '精确动作事件识别失败',
  F08: '缺少真实距离或校准', F09: '分析区间不足', F10: '不必要的全局质量阻断',
  F11: '算法不能处理当前运动模式', F12: '界面输入或状态逻辑错误', F13: '条件满足但未生成数值',
  F14: '其他具体原因',
}

export interface Phase5Failure {
  code: Phase5FailureCode
  stage: string
  detail: string
}

export interface WalkingEvidenceSplit {
  personPresent: boolean
  continuousWalking: boolean
  sideViewSupported: boolean
  horizontalDirection: 'left' | 'right' | 'toward' | 'away' | 'unknown'
  periodicMotion: boolean
  preciseEventsAvailable: boolean
  displacementBodyScales: number | null
  linearity: number | null
  scaleRatio: number | null
  hardBreakCount: number
  rhythm: RhythmEstimate | null
  events: readonly ResearchGaitEvent[]
  reasons: string[]
}

export interface Phase5ExecutionInput {
  metric: Id
  analysis: VideoAnalysis
  scheme: Phase5Scheme
  protocolApplicable: boolean
  nearLeft?: boolean
  forward?: 1 | -1
  marks?: Mark[]
  measuredDistanceMeters?: number | null
  groundLineY?: number | null
  userConfirmedProtocol?: boolean
  endReason?: string | null
}

export interface Phase5MetricExecution {
  metric: Id
  scheme: Phase5Scheme
  value: number | null
  unit: string
  status: Phase5ResultStatus
  method: string
  confidence: 'A' | 'B' | 'C' | null
  start: number | null
  end: number | null
  requiredLandmarkCoverage: number | null
  validDuration: number
  hardBreakCount: number
  softMissingCount: number
  manualInputRequired: boolean
  manualEventMarkersUsed: boolean
  firstFailure: Phase5Failure | null
  failureReasons: Phase5Failure[]
  notes: string[]
}

const units: Record<Id, string> = {
  M01: 'm/s', M02: 'steps/min', M03: 'm', M04: '%', M05: '%', M06: 'deg', M07: 'deg', M08: 'deg',
  M09: 'ratio', M10: 'leg-length ratio', M11: '%', M12: 'ratio', M13: 's', M14: 'ratio', M15: '%',
  M16: 's', M17: 's', M18: 's', M19: 's', M20: 'ms',
}

const fail = (input: Phase5ExecutionInput, failures: Phase5Failure[], partial: Partial<Phase5MetricExecution> = {}): Phase5MetricExecution => ({
  metric: input.metric, scheme: input.scheme, value: null, unit: units[input.metric], status: input.protocolApplicable ? 'unmeasurable' : 'not_applicable',
  method: 'none', confidence: null, start: null, end: null, requiredLandmarkCoverage: null, validDuration: 0,
  hardBreakCount: 0, softMissingCount: 0, manualInputRequired: false, manualEventMarkersUsed: false,
  firstFailure: failures[0] ?? null, failureReasons: failures, notes: [], ...partial,
})

const quantile = (values: readonly number[], probability: number) => {
  if (!values.length) return Number.NaN
  const sorted = values.slice().sort((a, b) => a - b)
  const position = (sorted.length - 1) * probability, lower = Math.floor(position), upper = Math.ceil(position)
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}

const closestTime = (analysis: VideoAnalysis, target: number) => analysis.frames.reduce((best, frame) =>
  Math.abs(frame.time - target) < Math.abs(best.time - target) ? frame : best, analysis.frames[0]).time

function frameRate(analysis: VideoAnalysis) {
  const duration = analysis.frames.length > 1 ? analysis.frames.at(-1)!.time - analysis.frames[0].time : 0
  return duration > 0 ? (analysis.frames.length - 1) / duration : 0
}

function automaticMarks(metric: Id, analysis: VideoAnalysis, start: number, end: number, rhythm: RhythmEstimate | null): Mark[] {
  const at = (fraction: number) => closestTime(analysis, start + (end - start) * fraction)
  if (metric === 'M06' || metric === 'M07') {
    const anchors = rhythm?.sourceTimes.filter(time => time >= start && time <= end) ?? []
    const selected = [...new Set(anchors.map(time => closestTime(analysis, time)))].sort((a, b) => a - b)
    return selected.length >= 2 ? selected.map(time => ({ label: '近侧着地', time })) : []
  }
  if (metric === 'M08') return [{ label: '开始', time: at(.05) }, { label: '结束', time: at(.95) }]
  if (metric === 'M09' || metric === 'M12') return [
    { label: '基线开始', time: at(0) }, { label: '基线结束', time: at(.15) },
    { label: '开始', time: at(.2) }, { label: '结束', time: at(.95) },
  ]
  if (metric === 'M14') return [
    { label: '基线开始', time: at(0) }, { label: '基线结束', time: at(.15) },
    { label: '开始', time: at(.2) }, { label: '结束', time: at(.95) },
  ]
  return []
}

export function splitWalkingEvidence(analysis: VideoAnalysis, start?: number, end?: number): WalkingEvidenceSplit {
  const recovered = inspectMetricQuality(analysis, 'M02', true).longestUsableSpan
  const first = start ?? recovered?.start ?? analysis.frames[0]?.time ?? 0
  const last = end ?? recovered?.end ?? analysis.frames.at(-1)?.time ?? 0
  const frames = analysis.frames.filter(frame => frame.time >= first && frame.time <= last)
  const personPresent = frames.some(frame => frame.points.some(point => jointVisible(point)))
  const direction = assessWalkingDirection(analysis, first, last, 'D4_metric_specific', 'M02')
  const samples = extractGaitSignals(frames, analysis.metadata.width, analysis.metadata.height,
    Math.max(0, analysis.frames.findIndex(frame => frame.time >= first)))
  const production = productionRhythmBaseline(frames, analysis.metadata.width, analysis.metadata.height, frameRate(analysis))
  const research = (['R1_adaptive_peaks', 'R2_autocorrelation', 'R3_dft'] as const)
    .map(method => estimateResearchRhythm(samples, method))
  const usable = [production, ...research].filter(result => result.cadenceStepsPerMinute !== null)
  const rhythm = usable.sort((a, b) => (b.confidence ?? .5) - (a.confidence ?? .5))[0] ?? null
  const periodicMotion = !!rhythm?.cadenceStepsPerMinute
  const hardBreakCount = frames.filter(frame => frame.issues.some(issue => ['absent', 'multiple', 'scene_change'].includes(issue))).length
  const sign = direction.direction === 'left' ? -1 : direction.direction === 'right' ? 1 : null
  const refined = sign ? refineResearchEvents(samples, sign, rhythm, 'C9_adaptive_interval') : null
  const events = refined?.events ?? []
  // Development-only motion gate: preserve side-crop (periodic legs plus measurable translation) while rejecting
  // the known side-view standing clip. This is an action-protocol check, not a clinical threshold.
  const translates = direction.straightWalkSupported || (direction.displacementBodyScales !== null &&
    direction.displacementBodyScales >= .25 && (direction.linearity ?? 0) >= .55)
  const continuousWalking = personPresent && direction.sideViewSupported && periodicMotion && translates &&
    hardBreakCount <= Math.max(1, frames.length * .05)
  const reasons = [direction.reason, rhythm?.reason ?? '没有形成可用运动周期。']
  if (!personPresent) reasons.push('没有目标人体证据。')
  if (!continuousWalking) reasons.push('目标人体、侧面机位、周期运动或连续性证据至少一项不足。')
  return { personPresent, continuousWalking, sideViewSupported: direction.sideViewSupported,
    horizontalDirection: direction.direction, periodicMotion, preciseEventsAvailable: events.filter(event => event.eventType === 'IC').length >= 3,
    displacementBodyScales: direction.displacementBodyScales, linearity: direction.linearity, scaleRatio: direction.scaleRatio,
    hardBreakCount, rhythm, events, reasons }
}

function baseFailures(input: Phase5ExecutionInput) {
  const failures: Phase5Failure[] = []
  if (!input.protocolApplicable) failures.push({ code: 'F05', stage: 'protocol', detail: '视频所属任务与该指标不匹配。' })
  if (!input.analysis.frames.length) failures.push({ code: 'F01', stage: 'decode', detail: '没有可分析的源视频帧。' })
  else if (!input.analysis.frames.some(frame => frame.points.some(point => jointVisible(point)))) failures.push({ code: 'F02', stage: 'pose', detail: '所有帧均未获得可见人体关键点。' })
  return failures
}

export function executePhase5Metric(input: Phase5ExecutionInput): Phase5MetricExecution {
  const failures = baseFailures(input)
  if (failures.length) return fail(input, failures)
  const leftQuality = inspectMetricQuality(input.analysis, input.metric, true)
  const rightQuality = inspectMetricQuality(input.analysis, input.metric, false)
  const nearLeft = input.nearLeft ?? leftQuality.usableFrames >= rightQuality.usableFrames
  const forward = input.forward ?? 1
  const quality = nearLeft ? leftQuality : rightQuality
  const total = input.analysis.frames.length
  const requiredLandmarkCoverage = total ? quality.usableFrames / total : 0
  const hardBreakCount = quality.hardBreakFrames, softMissingCount = quality.softMissingFrames
  const span = quality.longestUsableSpan
  const qualityBase = { requiredLandmarkCoverage, hardBreakCount, softMissingCount,
    start: span?.start ?? null, end: span?.end ?? null, validDuration: span ? span.end - span.start : 0 }
  if (!span || requiredLandmarkCoverage < .35) return fail(input, [
    { code: 'F03', stage: 'landmarks', detail: '该指标必要关键点覆盖不足 35%，没有形成可测连续区间。' },
  ], qualityBase)
  if (input.scheme === 'A0_production' && input.analysis.quality.status === 'retake') return fail(input, [
    { code: 'F10', stage: 'global_quality', detail: '生产全局质量状态阻断；后续方案将按指标必要点重新判断。' },
  ], qualityBase)

  const walkingMetric = ['M01','M02','M03','M04','M05','M06','M07','M08','M10'].includes(input.metric)
  const walking = walkingMetric ? splitWalkingEvidence(input.analysis, span.start, span.end) : null
  if (walkingMetric && !walking?.continuousWalking) {
    let failure: Phase5Failure
    if (!walking?.personPresent) failure = { code: 'F02', stage: 'pose', detail: '所选区间没有目标人体。' }
    else if (!walking.sideViewSupported) failure = { code: 'F05', stage: 'protocol', detail: '未确认侧面机位。' }
    else if (!walking.periodicMotion) failure = { code: span.end - span.start < 1.5 ? 'F09' : 'F07',
      stage: span.end - span.start < 1.5 ? 'interval' : 'rhythm', detail: '侧面动作区间没有形成可利用的运动周期。' }
    else if (walking.hardBreakCount > Math.max(1, input.analysis.frames.length * .05)) failure = {
      code: 'F09', stage: 'interval', detail: '连续区间仍包含过长的人体缺失、多人或切镜硬中断。' }
    else failure = { code: 'F05', stage: 'protocol', detail: '有侧面与周期证据，但没有确认连续水平前进行走。' }
    return fail(input, [failure], { ...qualityBase, notes: walking?.reasons ?? [] })
  }

  if (input.metric === 'M01') {
    const marks = input.marks ?? []
    const result = measureM01(input.measuredDistanceMeters ?? null, marks[0]?.time ?? null, marks.at(-1)?.time ?? null)
    if (result.value === null) return fail(input, [{ code: input.measuredDistanceMeters ? 'F06' : 'F08', stage: 'calibration', detail: result.reason }],
      { ...qualityBase, manualInputRequired: true, manualEventMarkersUsed: marks.length > 0 })
    return { ...fail(input, [], qualityBase), value: result.value, status: 'research_candidate', method: 'measured_route_torso_crossing',
      confidence: 'B', manualInputRequired: true, manualEventMarkersUsed: true, notes: ['必须由同一躯干参考通过两条实测线。'] }
  }
  if (input.metric === 'M02') {
    const rhythm = walking!.rhythm
    if (!rhythm?.cadenceStepsPerMinute) return fail(input, [{ code: 'F07', stage: 'rhythm', detail: '连续周期信号不足。' }], qualityBase)
    const lowRate = frameRate(input.analysis) < 10
    return { ...fail(input, [], qualityBase), value: rhythm.cadenceStepsPerMinute,
      status: lowRate || rhythm.evidenceLevel === 'needs_review' ? 'needs_review' : 'research_candidate', method: rhythm.method,
      confidence: lowRate || rhythm.evidenceLevel === 'needs_review' ? 'C' : 'B',
      notes: [rhythm.reason, ...(lowRate ? ['源采样率低于 10 FPS，只保留待复核节律候选。'] : [])] }
  }
  if (input.metric === 'M03' || input.metric === 'M04' || input.metric === 'M05') {
    const metric = input.metric
    const result = measurePhase4GaitMetric(metric, { events: walking!.events, rhythm: walking!.rhythm,
      distance: metric === 'M03' && input.measuredDistanceMeters ? { meters: input.measuredDistanceMeters,
        startSeconds: walking!.events[0]?.time ?? span.start, endSeconds: walking!.events.at(-1)?.time ?? span.end } : null })
    if (result.value === null) return fail(input, [{ code: metric === 'M03' && !input.measuredDistanceMeters ? 'F08' : metric === 'M05' ? 'F04' : 'F07',
      stage: 'metric', detail: result.failureReason ?? '精确事件条件不足。' }], { ...qualityBase, manualInputRequired: metric === 'M03' })
    return { ...fail(input, [], qualityBase), value: result.value, status: result.status, method: result.method,
      confidence: result.status === 'needs_review' ? 'C' : 'B', notes: result.conditions }
  }
  if (input.metric === 'M10') {
    if (input.groundLineY === null || input.groundLineY === undefined) return fail(input, [
      { code: 'F08', stage: 'calibration', detail: '缺少经画面核对的地线与摆动区间；不以足部像素纵坐标直接冒充离地高度。' },
    ], { ...qualityBase, manualInputRequired: true })
    const result = measureM10Proxy(input.analysis, { startSeconds: span.start, endSeconds: span.end, nearLeft,
      groundLineY: input.groundLineY })
    if (result.value === null) return fail(input, [{ code: 'F03', stage: 'metric', detail: result.reason }], qualityBase)
    return { ...fail(input, [], qualityBase), value: result.value, status: 'needs_review', method: 'm10_groundline_leg_ratio',
      confidence: 'C', manualInputRequired: true, notes: [result.reason] }
  }

  if (input.metric === 'M13') {
    if (input.scheme !== 'A5_user_confirmed' || !input.userConfirmedProtocol || !input.endReason) return {
      ...fail(input, [], qualityBase), value: span.end - span.start, status: 'needs_review', method: 'visible_standing_interval_candidate',
      confidence: 'C', manualInputRequired: true, notes: ['连续可见区间只是候选；需确认站立起止、支撑条件和结束原因后才能形成正式测量。'],
    }
    return { ...fail(input, [], qualityBase), value: span.end - span.start, status: 'research_candidate', method: 'confirmed_standing_interval',
      confidence: requiredLandmarkCoverage >= .95 ? 'A' : 'B', manualInputRequired: true, notes: [`结束原因：${input.endReason}`] }
  }

  const supplied = input.marks ?? []
  const marks = supplied.length ? supplied : input.scheme === 'A3_auto_interval' || input.scheme === 'A4_adaptive_metric' || input.scheme === 'A5_user_confirmed'
    ? automaticMarks(input.metric, input.analysis, span.start, span.end, walking?.rhythm ?? null) : []
  if (!marks.length) {
    const code: Phase5FailureCode = ['M16','M17','M18','M19','M20'].includes(input.metric) ? 'F11' : 'F06'
    return fail(input, [{ code, stage: 'interval', detail: code === 'F11'
      ? '现有算法不能在没有真实刺激、动作边界或人工事件的条件下可靠完成该任务。'
      : '尚未形成可复核的自动动作区间。' }], { ...qualityBase, manualInputRequired: true })
  }
  const measured = reviewMetric(input.metric, input.analysis, marks, nearLeft, forward)
  if (!measured.reading) return fail(input, [{ code: 'F13', stage: 'metric', detail: measured.reason }],
    { ...qualityBase, manualInputRequired: supplied.length === 0, manualEventMarkersUsed: supplied.length > 0 })
  return { ...fail(input, [], qualityBase), value: measured.reading.value, status: supplied.length ? 'research_candidate' : 'needs_review',
    method: supplied.length ? 'reviewed_metric_window' : 'automatic_metric_window_candidate', confidence: supplied.length ? 'B' : 'C',
    manualInputRequired: supplied.length === 0, manualEventMarkersUsed: supplied.length > 0,
    notes: supplied.length ? [] : ['自动选段只用于工程候选；没有独立参考时不得宣称测量准确。'] }
}

export function correctedModelRecord(input: { protocolApplicable: boolean; protocolPassed: boolean; value: number | null }) {
  const numericOutput = input.value !== null
  return { ...input, numericOutput, protocolFalseAcceptance: !input.protocolApplicable && numericOutput,
    logicallyConsistent: !numericOutput || input.protocolPassed }
}

export function selectPhase5Rhythm(estimates: readonly RhythmEstimate[]) {
  const usable = estimates.filter((estimate): estimate is RhythmEstimate & { cadenceStepsPerMinute: number } =>
    estimate.cadenceStepsPerMinute !== null && estimate.evidenceLevel !== 'unmeasurable')
  if (!usable.length) return { selected: null, status: 'unmeasurable' as const, reason: 'R0—R3 均未输出可用周期。' }
  const values = usable.map(estimate => estimate.cadenceStepsPerMinute).sort((a, b) => a - b)
  const center = quantile(values, .5), agreeing = usable.filter(estimate => Math.abs(estimate.cadenceStepsPerMinute - center) / center <= .15)
  if (agreeing.length < 2 && usable.length > 1) return { selected: usable[0], status: 'needs_review' as const,
    reason: 'R0—R3 的节律候选相差超过 15%，保留候选但不自动确认。' }
  const selected = agreeing.sort((a, b) => (b.confidence ?? .5) - (a.confidence ?? .5))[0] ?? usable[0]
  return { selected, status: selected.evidenceLevel === 'needs_review' ? 'needs_review' as const : 'research_candidate' as const,
    reason: `${agreeing.length || 1} 个方法在开发容差内支持该节律；尚无独立步频真值。` }
}

