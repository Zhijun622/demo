import type { Id } from '../catalog/demoScoringProfile'
import { requiredPoints } from '../catalog/metricPoints'
import { measureM16Trials, reviewMetric, type BimanualOnsetTrial, type Mark } from '../catalog/videoMetrics'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'
import { inspectMetricQuality } from './qualityRecovery'
import { assessWalkingDirection } from './walkingDirectionResearch'
import { extractGaitSignals } from './gaitSignals'
import { productionRhythmBaseline, estimateResearchRhythm, type RhythmEstimate } from './rhythmResearch'
import { productionEventBaseline, type ResearchGaitEvent } from './gaitEventResearch'
import { refineResearchEvents, type EventRefinementMethod, type ScoredResearchEvent } from './eventRefinement'
import { measureM01, measureM10Proxy, measurePhase4GaitMetric } from './metricExecutionResearch'
import type { MotorTaskId } from '../../../types/motorAssessment'
import { requirementsFor, type FeatureName } from './metricRequirements'
import { availableSeries, extractMotionFeatures, featureCoverage, type MotionFeatureCache, type MotionFeatureId } from './motionFeatures'
import { detectMotionPhases } from './motionPhases'
import { inspectTopologyQuality } from './topologyQuality'
import { summarizeBasicMotion, type BasicMotionSummary, type LocalMotionProxy } from './basicMotionSummary'
import { reviewTrialTiming } from '../videoAnalysis/reactionTiming'
import type { ReactionEvent } from '../videoAnalysis/videoMeasurements'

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
  rhythmCandidates: readonly RhythmEstimate[]
  events: readonly ResearchGaitEvent[]
  eventCandidates: readonly ResearchGaitEvent[]
  rejectedEvents: readonly ScoredResearchEvent[]
  eventMethod: EventRefinementMethod | null
  reasons: string[]
}

export interface DistanceMeasurementRecord {
  videoId: string
  videoHash: string
  meters: number
  startPosition: string
  endPosition: string
  startSeconds: number
  endSeconds: number
  method: string
  confirmed: boolean
  analysisStartSeconds: number
  analysisEndSeconds: number
}

export interface ConfirmedGaitEvent {
  eventType: 'IC' | 'TO'
  side: 'LEFT' | 'RIGHT'
  time: number
  sourceFrame: number
  confirmedBy: 'independent_reviewer'
}

export interface StableBaselineInterval {
  startSeconds: number
  endSeconds: number
  confirmed: boolean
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
  M16: 'ms', M17: 's', M18: 's', M19: 's', M20: 'ms',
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
    hardBreakCount, rhythm, rhythmCandidates:[production,...research], events,
    eventCandidates:refined?.rawCandidates??[],rejectedEvents:refined?.rejected??[],eventMethod:refined?.method??null,reasons }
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
  if (usable.length === 1) return { selected: usable[0], status: 'needs_review' as const,
    reason: '只有一个节律方法输出候选，不能仅凭单一低频或峰值信号自动确认步频。' }
  const values = usable.map(estimate => estimate.cadenceStepsPerMinute).sort((a, b) => a - b)
  const center = quantile(values, .5), agreeing = usable.filter(estimate => Math.abs(estimate.cadenceStepsPerMinute - center) / center <= .15)
  if (agreeing.length < 2 && usable.length > 1) return { selected: usable[0], status: 'needs_review' as const,
    reason: 'R0—R3 的节律候选相差超过 15%，保留候选但不自动确认。' }
  const selected = agreeing.sort((a, b) => (b.confidence ?? .5) - (a.confidence ?? .5))[0] ?? usable[0]
  return { selected, status: selected.evidenceLevel === 'needs_review' ? 'needs_review' as const : 'research_candidate' as const,
    reason: `${agreeing.length || 1} 个方法在开发容差内支持该节律；尚无独立步频真值。` }
}

export type Phase51Scheme = 'B0_production' | 'B1_phase5_frozen' | 'B2_metric_dependencies' |
  'B3_signal_intervals' | 'B4_local_features' | 'B5_user_inputs'

export interface Phase51ExecutionInput {
  metric: Id
  analysis: VideoAnalysis
  scheme: Phase51Scheme
  selectedTask: MotorTaskId
  /** Evaluation label only. executePhase51Metric deliberately never reads this field. */
  groundTruthApplicable?: boolean
  nearLeft?: boolean
  forward?: 1 | -1
  marks?: Mark[]
  measuredDistanceMeters?: number | null
  distanceRecord?: DistanceMeasurementRecord | null
  groundLineY?: number | null
  userConfirmedProtocol?: boolean
  endReason?: string | null
  featureCache?: MotionFeatureCache
  analysisInterval?: AnalysisInterval
  videoId?: string
  videoHash?: string
  confirmedGaitEvents?: readonly ConfirmedGaitEvent[]
  stableBaseline?: StableBaselineInterval | null
  bimanualTrials?: readonly BimanualOnsetTrial[]
  reactionTrials?: readonly ReactionEvent[]
  eventCountConfirmed?: boolean
  invalidRequestedInterval?: boolean
  phase52Stage?: 'E2_interval' | 'E3_formula' | 'E4_normalization' | 'E5_evidence'
  basicMotionSummary?: BasicMotionSummary
}

export interface AnalysisInterval {
  videoId: string | null
  videoHash: string | null
  sourceStartTimestamp: number
  sourceEndTimestamp: number
  sourceStartFrame: number
  sourceEndFrame: number
  source: 'quality_span' | 'signal_phase' | 'reviewed_marks'
  task: MotorTaskId
  metric: Id
  userConfirmed: boolean
  measuredDistanceMeters: number | null
  groundLineY: number | null
}

export type Phase52MeasurementKind = 'formal_metric' | 'local_kinematic_proxy' | 'technical_estimate' | 'none'

export interface Phase51MetricExecution extends Omit<Phase5MetricExecution,'scheme'> {
  scheme: Phase51Scheme
  selectedTask: MotorTaskId
  detectedTaskEvidence: string[]
  protocolPassed: boolean
  numericOutput: boolean
  usedFeatures: FeatureName[]
  unavailableFeatures: FeatureName[]
  rejectedMethods: { method:string; reason:string }[]
  intervalSource: 'production' | 'phase5_frozen' | 'quality_span' | 'signal_phase' | 'reviewed_marks' | 'none'
  analysisInterval: AnalysisInterval | null
  selectedTaskMatches: boolean
  detectedProtocolStatus: 'passed' | 'rejected' | 'unknown'
  measurementReady: boolean
  measurementKind: Phase52MeasurementKind
  evaluationApplicable: boolean | null
  userProtocolConfirmed: boolean
  rhythmCandidates: readonly RhythmEstimate[]
  secondaryValue?: number | null
  secondaryUnit?: string | null
  leftRequiredLandmarkCoverage: number | null
  rightRequiredLandmarkCoverage: number | null
  availableMotionFeatures: MotionFeatureId[]
  localProxyResults: LocalMotionProxy[]
  diagnosticConditions: Phase5Failure[]
}

const taskMatches=(metric:Id,selectedTask:MotorTaskId)=>requirementsFor(metric).taskProtocol.includes(selectedTask)
const featureId:Partial<Record<FeatureName,MotionFeatureId>>={
  pelvis_translation:'pelvis_x',knee_angle:'left_knee_angle_deg',hip_angle:'left_hip_angle_deg',trunk_axis:'trunk_angle_deg',
  trunk_sway:'trunk_center_x',left_reach:'left_wrist_relative_x',right_reach:'right_wrist_relative_x',
  standing_stillness:'pose_motion_energy',forward_reach:'left_wrist_relative_x',alternating_wrist_motion:'left_wrist_relative_x',
  bilateral_wrist_onset:'left_wrist_relative_x',functional_mobility:'pose_motion_energy',turning_motion:'pose_motion_energy',
}

function adaptLegacy(input:Phase51ExecutionInput,legacy:Phase5MetricExecution,intervalSource:Phase51MetricExecution['intervalSource']):Phase51MetricExecution{
  const requirements=requirementsFor(input.metric),protocolPassed=taskMatches(input.metric,input.selectedTask)
  return {...legacy,scheme:input.scheme,selectedTask:input.selectedTask,detectedTaskEvidence:[
    protocolPassed?'所选任务与指标协议一致。':'所选任务与指标协议不一致。',
  ],protocolPassed,numericOutput:legacy.value!==null,usedFeatures:[],unavailableFeatures:requirements.requiredFeatures.slice(),
  rejectedMethods:legacy.value===null?[{method:legacy.method,reason:legacy.firstFailure?.detail??'未输出数值。'}]:[],intervalSource,
  analysisInterval:null,selectedTaskMatches:protocolPassed,detectedProtocolStatus:protocolPassed?'unknown':'rejected',
   measurementReady:legacy.value!==null&&Number.isFinite(legacy.value),measurementKind:legacy.value!==null?'technical_estimate':'none',
   evaluationApplicable:input.groundTruthApplicable??null,userProtocolConfirmed:input.userConfirmedProtocol===true,rhythmCandidates:[],
   leftRequiredLandmarkCoverage:null,rightRequiredLandmarkCoverage:null,availableMotionFeatures:[],localProxyResults:[],diagnosticConditions:legacy.failureReasons}
}

function phase51Failure(input:Phase51ExecutionInput,failures:Phase5Failure[],base:Partial<Phase51MetricExecution>={}):Phase51MetricExecution{
  const requirements=requirementsFor(input.metric),selectedTaskMatches=taskMatches(input.metric,input.selectedTask)
  const protocolPassed=base.protocolPassed??false
  const rejected=failures.some(failure=>failure.code==='F05')||!selectedTaskMatches
  return {metric:input.metric,scheme:input.scheme,value:null,unit:units[input.metric],status:selectedTaskMatches?'unmeasurable':'not_applicable',
    method:'none',confidence:null,start:null,end:null,requiredLandmarkCoverage:null,validDuration:0,hardBreakCount:0,softMissingCount:0,
    manualInputRequired:false,manualEventMarkersUsed:false,firstFailure:failures[0]??null,failureReasons:failures,notes:[],
    selectedTask:input.selectedTask,detectedTaskEvidence:[],protocolPassed,numericOutput:false,usedFeatures:[],
    unavailableFeatures:requirements.requiredFeatures.slice(),rejectedMethods:failures.map(failure=>({method:failure.stage,reason:failure.detail})),intervalSource:'none',
    analysisInterval:null,selectedTaskMatches,detectedProtocolStatus:rejected?'rejected':'unknown',measurementReady:false,
    measurementKind:'none',evaluationApplicable:input.groundTruthApplicable??null,userProtocolConfirmed:input.userConfirmedProtocol===true,
    rhythmCandidates:[],leftRequiredLandmarkCoverage:null,rightRequiredLandmarkCoverage:null,availableMotionFeatures:[],localProxyResults:[],
    diagnosticConditions:failures,...base}
}

function makeAnalysisInterval(input:Phase51ExecutionInput,start:number,end:number,source:AnalysisInterval['source']):AnalysisInterval|null{
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null
  const selected=input.analysis.frames.map((frame,index)=>({frame,index})).filter(({frame})=>frame.time>=start&&frame.time<=end)
  if(!selected.length)return null
  return {videoId:input.videoId??null,videoHash:input.videoHash??null,
    sourceStartTimestamp:selected[0].frame.time,sourceEndTimestamp:selected.at(-1)!.frame.time,
    sourceStartFrame:selected[0].index,sourceEndFrame:selected.at(-1)!.index,source,task:input.selectedTask,metric:input.metric,
    userConfirmed:source==='reviewed_marks'&&input.userConfirmedProtocol===true,
    measuredDistanceMeters:input.measuredDistanceMeters??null,groundLineY:input.groundLineY??null}
}

function sourceStep(analysis:VideoAnalysis){
  const gaps=analysis.frames.slice(1).map((frame,index)=>frame.time-analysis.frames[index].time).filter(value=>value>0&&Number.isFinite(value))
  return gaps.length?quantile(gaps,.5):0
}

function distanceRecordFailures(input:Phase51ExecutionInput,interval:AnalysisInterval,record:DistanceMeasurementRecord|null|undefined){
  const failures:Phase5Failure[]=[]
  if(!record){failures.push({code:'F08',stage:'distance',detail:'缺少独立实测距离记录。'});return failures}
  if(!record.confirmed)failures.push({code:'F08',stage:'distance_confirmation',detail:'实测距离及其起终位置尚未确认。'})
  if(!Number.isFinite(record.meters)||record.meters<=0)failures.push({code:'F08',stage:'distance',detail:'实测距离必须大于零。'})
  if(!record.startPosition.trim()||!record.endPosition.trim()||!record.method.trim())failures.push({code:'F08',stage:'distance_metadata',detail:'距离记录缺少起点、终点或测量方式。'})
  if(!Number.isFinite(record.startSeconds)||!Number.isFinite(record.endSeconds)||record.endSeconds<=record.startSeconds)
    failures.push({code:'F06',stage:'route_timing',detail:'实测路线起终事件时间无效。'})
  if(!input.videoId||!input.videoHash||record.videoId!==input.videoId||record.videoHash!==input.videoHash)
    failures.push({code:'F12',stage:'distance_binding',detail:'距离记录不属于当前视频；更换视频后必须重新确认。'})
  const tolerance=Math.max(sourceStep(input.analysis)*1.1,1e-6)
  if(Math.abs(record.analysisStartSeconds-interval.sourceStartTimestamp)>tolerance||Math.abs(record.analysisEndSeconds-interval.sourceEndTimestamp)>tolerance)
    failures.push({code:'F12',stage:'distance_binding',detail:'距离记录绑定的分析区间与当前实际计算区间不一致。'})
  if(record.startSeconds<interval.sourceStartTimestamp-tolerance||record.endSeconds>interval.sourceEndTimestamp+tolerance)
    failures.push({code:'F12',stage:'distance_binding',detail:'路线起终事件不在当前实际计算区间内。'})
  return failures
}

function rangeIn(cache:MotionFeatureCache,feature:MotionFeatureId,start:number,end:number){
  const values=availableSeries(cache,feature).filter(sample=>sample.sourceTimestamp>=start&&sample.sourceTimestamp<=end).map(sample=>sample.value)
  return values.length>=3?quantile(values,.95)-quantile(values,.05):null
}

function medianIn(cache:MotionFeatureCache,feature:MotionFeatureId,start:number,end:number){
  const values=availableSeries(cache,feature).filter(sample=>sample.sourceTimestamp>=start&&sample.sourceTimestamp<=end).map(sample=>sample.value)
  return values.length>=3?quantile(values,.5):null
}

function rawRangeIn(cache:MotionFeatureCache,feature:MotionFeatureId,start:number,end:number){
  const values=availableSeries(cache,feature).filter(sample=>sample.sourceTimestamp>=start&&sample.sourceTimestamp<=end).map(sample=>sample.value)
  return values.length>=3?Math.max(...values)-Math.min(...values):null
}

function mean(values:readonly number[]){return values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null}

function cycleRanges(cache:MotionFeatureCache,feature:MotionFeatureId,events:readonly ConfirmedGaitEvent[],side:'left'|'right'){
  const expected=side==='left'?'LEFT':'RIGHT'
  const contacts=events.filter(event=>event.confirmedBy==='independent_reviewer'&&event.eventType==='IC'&&event.side===expected).sort((a,b)=>a.time-b.time)
  return contacts.slice(1).flatMap((event,index)=>{
    const value=rawRangeIn(cache,feature,contacts[index].time,event.time)
    return value===null?[]:[value]
  })
}

function reachRange2d(cache:MotionFeatureCache,side:'left'|'right',start:number,end:number){
  const xs=availableSeries(cache,`${side}_wrist_relative_x` as MotionFeatureId).filter(sample=>sample.sourceTimestamp>=start&&sample.sourceTimestamp<=end)
  const ys=new Map(availableSeries(cache,`${side}_wrist_relative_y` as MotionFeatureId).map(sample=>[sample.sourceFrame,sample.value]))
  const points=xs.flatMap(sample=>ys.has(sample.sourceFrame)?[{x:sample.value,y:ys.get(sample.sourceFrame)!}]:[])
  if(points.length<3)return null
  const origin=points[0]
  return Math.max(...points.map(point=>Math.hypot(point.x-origin.x,point.y-origin.y)))
}

function forwardReach(cache:MotionFeatureCache,side:'left'|'right',baselineStart:number,baselineEnd:number,actionEnd:number,forward:1|-1){
  const series=availableSeries(cache,`${side}_wrist_relative_x` as MotionFeatureId)
  const baselineValues=series.filter(sample=>sample.sourceTimestamp>=baselineStart&&sample.sourceTimestamp<=baselineEnd).map(sample=>sample.value)
  const actionValues=series.filter(sample=>sample.sourceTimestamp>baselineEnd&&sample.sourceTimestamp<=actionEnd).map(sample=>sample.value)
  if(baselineValues.length<3||actionValues.length<3)return null
  const baseline=quantile(baselineValues,.5)
  return Math.max(...actionValues.map(value=>forward*(value-baseline)))
}

function detectStableBaseline(cache:MotionFeatureCache,side:'left'|'right',start:number,end:number){
  const values=availableSeries(cache,`${side}_wrist_relative_x` as MotionFeatureId).filter(sample=>sample.sourceTimestamp>=start&&sample.sourceTimestamp<=end)
  if(values.length<8)return null
  const windowSeconds=Math.min(.75,Math.max(.4,(end-start)*.2)),candidates:{start:number;end:number;range:number}[]=[]
  for(const sample of values){
    const window=values.filter(value=>value.sourceTimestamp>=sample.sourceTimestamp&&value.sourceTimestamp<=sample.sourceTimestamp+windowSeconds)
    if(window.length<4||window.at(-1)!.sourceTimestamp>=end-windowSeconds*.5)continue
    const range=quantile(window.map(value=>value.value),.95)-quantile(window.map(value=>value.value),.05)
    candidates.push({start:window[0].sourceTimestamp,end:window.at(-1)!.sourceTimestamp,range})
  }
  return candidates.sort((a,b)=>a.range-b.range)[0]??null
}

function signedHipCycleRanges(input:Phase51ExecutionInput,events:readonly ConfirmedGaitEvent[],nearLeft:boolean,forward:1|-1){
  const shoulder=nearLeft?11:12,hip=nearLeft?23:24,knee=nearLeft?25:26,side=nearLeft?'left':'right'
  const series=input.analysis.frames.flatMap(frame=>{
    const S=frame.points[shoulder],H=frame.points[hip],K=frame.points[knee]
    if(!jointVisible(S)||!jointVisible(H)||!jointVisible(K))return []
    const dx=(H!.x-S!.x)*input.analysis.metadata.width,dy=(H!.y-S!.y)*input.analysis.metadata.height
    const tx=(K!.x-H!.x)*input.analysis.metadata.width,ty=(K!.y-H!.y)*input.analysis.metadata.height
    const length=Math.hypot(dx,dy)
    if(length<1e-6)return []
    let fx=-dy,fy=dx
    if(fx*forward<0){fx=-fx;fy=-fy}
    return [{time:frame.time,value:Math.atan2(tx*fx+ty*fy,tx*dx+ty*dy)*180/Math.PI}]
  })
  const expected=side==='left'?'LEFT':'RIGHT'
  const contacts=events.filter(event=>event.confirmedBy==='independent_reviewer'&&event.eventType==='IC'&&event.side===expected).sort((a,b)=>a.time-b.time)
  return contacts.slice(1).flatMap((event,index)=>{
    const values=series.filter(sample=>sample.time>=contacts[index].time&&sample.time<=event.time).map(sample=>sample.value)
    return values.length>=3?[Math.max(...values)-Math.min(...values)]:[]
  })
}

function chooseSide(input:Phase51ExecutionInput){return input.nearLeft??null}

function requiredAvailability(cache:MotionFeatureCache,features:readonly FeatureName[]){
  const used:FeatureName[]=[],unavailable:FeatureName[]=[]
  for(const feature of features){
    const id=featureId[feature]
    if(feature==='person'||feature==='leg_periodicity'||feature==='precise_contacts'||feature==='bilateral_contacts'||
      feature==='visible_cue'||feature==='confirmed_response'||feature==='obstacle_contact')continue
    if(id&&featureCoverage(cache,id)>=.35)used.push(feature);else unavailable.push(feature)
  }
  return {used,unavailable}
}

function metricLocalProxies(metric:Id,summary:BasicMotionSummary){
  if(metric==='M06')return summary.localProxies.filter(proxy=>proxy.id.includes('knee_angle'))
  if(metric==='M07')return summary.localProxies.filter(proxy=>proxy.id.includes('hip_angle'))
  if(metric==='M08')return summary.localProxies.filter(proxy=>proxy.id.includes('trunk_angle'))
  if(metric==='M14')return summary.localProxies.filter(proxy=>proxy.id.includes('wrist_local_amplitude'))
  return []
}

/**
 * Phase 5.1 calculation path. Applicability labels are not calculation inputs: only the selected task,
 * observed pose/motion evidence and explicit user measurements can authorize a result.
 */
export function executePhase51Metric(input:Phase51ExecutionInput):Phase51MetricExecution{
  if(input.scheme==='B0_production')return adaptLegacy(input,executePhase5Metric({...input,scheme:'A0_production',protocolApplicable:taskMatches(input.metric,input.selectedTask)}),'production')
  if(input.scheme==='B1_phase5_frozen')return adaptLegacy(input,executePhase5Metric({...input,scheme:'A4_adaptive_metric',protocolApplicable:taskMatches(input.metric,input.selectedTask)}),'phase5_frozen')
  const requirements=requirementsFor(input.metric),protocolPassed=taskMatches(input.metric,input.selectedTask)
  if(!protocolPassed)return phase51Failure(input,[{code:'F05',stage:'selected_task',detail:`所选任务 ${input.selectedTask} 不属于 ${input.metric} 的任务协议。`}],{
    protocolPassed:false,detectedTaskEvidence:['仅使用用户选择任务和画面证据；没有读取评价标签。']})
  if(!input.analysis.frames.length)return phase51Failure(input,[{code:'F01',stage:'decode',detail:'没有可分析的源视频帧。'}])
  if(!input.analysis.frames.some(frame=>frame.points.some(point=>jointVisible(point))))return phase51Failure(input,[{code:'F02',stage:'pose',detail:'没有目标人体关键点证据。'}])
  if(input.invalidRequestedInterval)return phase51Failure(input,[{code:'F12',stage:'analysis_interval',detail:'人工分析区间无效；已明确阻止计算，没有回退到自动区间。'}],{
    selectedTaskMatches:true,detectedProtocolStatus:'unknown',protocolPassed:false})
  const nearLeft=chooseSide(input),sideSpecific=['M06','M07','M08','M10','M14'].includes(input.metric)
  const cache=input.featureCache??extractMotionFeatures(input.analysis)
  const basicMotion=input.basicMotionSummary??summarizeBasicMotion(input.analysis,cache,nearLeft===null?null:nearLeft?'left':'right')
  const leftQuality=inspectMetricQuality(input.analysis,input.metric,true)
  const rightQuality=inspectMetricQuality(input.analysis,input.metric,false)
  const quality=nearLeft===null
    ? (leftQuality.usableFrames>=rightQuality.usableFrames?leftQuality:rightQuality)
    : (nearLeft?leftQuality:rightQuality)
  const span=quality.longestUsableSpan
  const coverage=input.analysis.frames.length?quality.usableFrames/input.analysis.frames.length:0
  const qualityBase={requiredLandmarkCoverage:coverage,hardBreakCount:quality.hardBreakFrames,softMissingCount:quality.softMissingFrames,
    start:span?.start??null,end:span?.end??null,validDuration:span?span.end-span.start:0,
    leftRequiredLandmarkCoverage:input.analysis.frames.length?leftQuality.usableFrames/input.analysis.frames.length:0,
    rightRequiredLandmarkCoverage:input.analysis.frames.length?rightQuality.usableFrames/input.analysis.frames.length:0,
    availableMotionFeatures:basicMotion.series.filter(series=>series.coverage>0).map(series=>series.feature),
    localProxyResults:metricLocalProxies(input.metric,basicMotion)}
  const nearSideCondition:Phase5Failure|null=sideSpecific&&nearLeft===null
    ?{code:'F04',stage:'near_side',detail:'近镜侧尚未确认；已保留双侧基础运动信息，但不会按可见率自动选择正式测量侧。'}:null
  if(!span||coverage<.35){
    const failures:Phase5Failure[]=[{code:'F03',stage:'landmarks',detail:'本指标必要关键点没有形成可用连续区间。'}]
    if(nearSideCondition)failures.unshift(nearSideCondition)
    return phase51Failure(input,failures,{...qualityBase,manualInputRequired:nearSideCondition!==null,diagnosticConditions:failures})
  }
  const phases=detectMotionPhases(input.analysis,cache,input.selectedTask)
  const expectedKind=input.selectedTask==='stand_quiet'?'static_standing':input.selectedTask.startsWith('walk')?'walking':
    input.selectedTask.startsWith('seated_')&&input.selectedTask!=='seated_go_no_go'?'upper_limb_action':
      input.selectedTask==='turn_180'?'turning':input.selectedTask==='seated_go_no_go'?'reaction_motion':'functional_mobility'
  const detected=phases.find(phase=>phase.kind===expectedKind)
  const walkingFallback=input.selectedTask.startsWith('walk')?splitWalkingEvidence(input.analysis,span.start,span.end):null
  const fallbackWalkingInterval=walkingFallback?.continuousWalking?{start:span.start,end:span.end,source:'signal_phase' as const}:null
  const selectedInterval=input.analysisInterval??(input.marks?.length?makeAnalysisInterval(input,input.marks[0].time,input.marks.at(-1)!.time,'reviewed_marks'):
    input.scheme==='B2_metric_dependencies'?makeAnalysisInterval(input,span.start,span.end,'quality_span'):
      detected?makeAnalysisInterval(input,detected.start,detected.end,'signal_phase'):
        fallbackWalkingInterval?makeAnalysisInterval(input,fallbackWalkingInterval.start,fallbackWalkingInterval.end,'signal_phase'):null)
  if(input.analysisInterval){
    const bindingFailures:Phase5Failure[]=[]
    if(input.analysisInterval.task!==input.selectedTask||input.analysisInterval.metric!==input.metric)
      bindingFailures.push({code:'F12',stage:'interval_binding',detail:'人工区间绑定的任务或指标与当前计算不一致。'})
    if(input.videoId&&input.analysisInterval.videoId!==input.videoId||input.videoHash&&input.analysisInterval.videoHash!==input.videoHash)
      bindingFailures.push({code:'F12',stage:'interval_binding',detail:'人工区间不属于当前视频。'})
    if(!input.analysis.frames.some(frame=>frame.time===input.analysisInterval!.sourceStartTimestamp)||!input.analysis.frames.some(frame=>frame.time===input.analysisInterval!.sourceEndTimestamp))
      bindingFailures.push({code:'F12',stage:'interval_binding',detail:'人工区间边界不是当前视频的真实源时间戳。'})
    if(bindingFailures.length)return phase51Failure(input,bindingFailures,{...qualityBase,analysisInterval:input.analysisInterval,intervalSource:'reviewed_marks',manualInputRequired:true})
  }
  const availability=requiredAvailability(cache,requirements.requiredFeatures)
  const topology=input.scheme==='B4_local_features'||input.scheme==='B5_user_inputs'?inspectTopologyQuality(input.analysis):[]
  const evidence=[`所选任务：${input.selectedTask}`,...(detected?.evidence??[]),
    ...(!detected&&fallbackWalkingInterval?['滑窗边界不稳定；使用通过连续步行信号检查的完整质量区间。']:[]),
    ...(topology.length?[`局部拓扑标记 ${topology.length} 项，仅影响相关链条。`]:[])]
  const protocolSpecificEvidence=input.selectedTask.startsWith('walk')?fallbackWalkingInterval!==null:
    input.selectedTask==='stand_quiet'?detected?.kind==='static_standing':false
  const detectedProtocolStatus:Phase51MetricExecution['detectedProtocolStatus']=protocolSpecificEvidence?'passed':'unknown'
  const common={...qualityBase,protocolPassed:detectedProtocolStatus==='passed',selectedTaskMatches:true,detectedProtocolStatus,detectedTaskEvidence:evidence,
    usedFeatures:availability.used,unavailableFeatures:availability.unavailable,analysisInterval:selectedInterval,
    intervalSource:selectedInterval?.source??'none' as Phase51MetricExecution['intervalSource'],
    diagnosticConditions:nearSideCondition?[nearSideCondition]:[]}
  const done=(value:number,method:string,status:Phase5ResultStatus,notes:string[]=[],confidence:'A'|'B'|'C'='B',measurementKind:Phase52MeasurementKind='technical_estimate'):Phase51MetricExecution=>Number.isFinite(value)?({
    ...phase51Failure(input,[],common),value,status,method,confidence,numericOutput:true,firstFailure:null,failureReasons:[],
    rejectedMethods:[],notes,start:selectedInterval?.sourceStartTimestamp??span.start,end:selectedInterval?.sourceEndTimestamp??span.end,
    validDuration:(selectedInterval?.sourceEndTimestamp??span.end)-(selectedInterval?.sourceStartTimestamp??span.start),unavailableFeatures:[],
    measurementReady:true,measurementKind,
  }):phase51Failure(input,[{code:'F13',stage:'numeric_output',detail:'计算产生了非有限数值，已阻止输出。'}],common)
  const reject=(code:Phase5FailureCode,stage:string,detail:string,manualInputRequired=false)=>{
    const failure:Phase5Failure={code,stage,detail},diagnosticConditions=[...(common.diagnosticConditions??[]),failure]
    return phase51Failure(input,[failure],{
    ...common,protocolPassed:code==='F05'?false:common.protocolPassed,
    detectedProtocolStatus:code==='F05'?'rejected':common.detectedProtocolStatus,manualInputRequired:manualInputRequired||nearSideCondition!==null,
    rejectedMethods:[{method:stage,reason:detail}],diagnosticConditions})
  }
  if(input.metric==='M01'){
    const interval=selectedInterval??(input.distanceRecord?makeAnalysisInterval(input,input.distanceRecord.analysisStartSeconds,input.distanceRecord.analysisEndSeconds,'reviewed_marks'):null)
    if(!interval)return reject('F06','route_interval','缺少与当前视频绑定的实测路线分析区间。',true)
    const bindingFailures=distanceRecordFailures(input,interval,input.distanceRecord)
    const routeWalking=splitWalkingEvidence(input.analysis,interval.sourceStartTimestamp,interval.sourceEndTimestamp)
    if(!routeWalking.continuousWalking)bindingFailures.push({code:'F05',stage:'walking_protocol',detail:'实测路线区间没有形成真实连续步行动作证据。'})
    if(bindingFailures.length)return phase51Failure(input,bindingFailures,{...common,analysisInterval:interval,intervalSource:interval.source,
      protocolPassed:false,detectedProtocolStatus:bindingFailures.some(failure=>failure.code==='F05')?'rejected':common.detectedProtocolStatus,manualInputRequired:true})
    const record=input.distanceRecord!,result=measureM01(record.meters,record.startSeconds,record.endSeconds)
    return result.value===null?reject('F06','route_timing',result.reason,true):{
      ...done(result.value,'measured_route_torso_crossing','research_candidate',['独立实测距离、起终位置与躯干过线时刻均绑定当前视频和实际区间。'],'B','formal_metric'),
      manualInputRequired:true,manualEventMarkersUsed:true,analysisInterval:interval,start:interval.sourceStartTimestamp,end:interval.sourceEndTimestamp}
  }
  if(['M02','M03','M04','M05'].includes(input.metric)){
    const interval=selectedInterval??makeAnalysisInterval(input,span.start,span.end,'quality_span')!
    const walking=splitWalkingEvidence(input.analysis,interval.sourceStartTimestamp,interval.sourceEndTimestamp)
    if(input.metric==='M02'){
      if(!walking.continuousWalking)return reject('F05','walking_protocol','画面未同时满足侧面、连续水平前进和周期运动证据。')
      if(!walking.periodicMotion||!walking.rhythm?.cadenceStepsPerMinute)return reject('F07','rhythm','步行区间没有形成可复核节律。')
      const selected=selectPhase5Rhythm(walking.rhythmCandidates)
      const usableRhythms=walking.rhythmCandidates.filter(candidate=>candidate.cadenceStepsPerMinute!==null&&candidate.evidenceLevel!=='unmeasurable')
      if(usableRhythms.length<2)return reject('F07','rhythm_consensus','只有单一节律方法输出候选；静态前后缀或低频趋势不能单独制造步频数值。')
      const lowRate=frameRate(input.analysis)<10
      const chosen=selected.selected??walking.rhythm
      return {...done(chosen.cadenceStepsPerMinute!,chosen.method,lowRate||selected.status==='needs_review'?'needs_review':'research_candidate',
        [selected.reason,chosen.reason,'周期节律估计与精确落脚事件分别保存。'],lowRate?'C':'B','technical_estimate'),rhythmCandidates:walking.rhythmCandidates}
    }
    const metric=input.metric as 'M03'|'M04'|'M05'
    if(!walking.continuousWalking)return reject('F05','walking_protocol','画面未同时满足侧面、连续水平前进和周期运动证据。')
    if(metric==='M03'){
      const bindingFailures=distanceRecordFailures(input,interval,input.distanceRecord)
      if(bindingFailures.length)return phase51Failure(input,bindingFailures,{...common,analysisInterval:interval,intervalSource:interval.source,manualInputRequired:true})
      const record=input.distanceRecord!,contacts=(input.confirmedGaitEvents??[]).filter(event=>event.eventType==='IC'&&
        event.time>=record.startSeconds&&event.time<=record.endSeconds).sort((a,b)=>a.time-b.time)
      if(contacts.length>=2){
        const value=record.meters/(contacts.length-1)
        return done(value,'m03_independently_confirmed_contacts','research_candidate',[
          `使用 ${contacts.length} 个独立人工确认 IC；距离和接触事件来自相互独立的记录。`],'B','formal_metric')
      }
      const rhythmSelection=selectPhase5Rhythm(walking.rhythmCandidates),cadence=rhythmSelection.selected?.cadenceStepsPerMinute
      if(!cadence)return reject('F07','step_length','没有独立确认 IC，也没有可用步频，无法估计平均步长。',true)
      const speed=record.meters/(record.endSeconds-record.startSeconds)
      return done(speed*60/cadence,'m03_speed_cadence_technical_estimate','needs_review',[
        '由同区间实测步速与工程步频换算；不是基于独立接触事件的原 M03 正式测量。',rhythmSelection.reason],'C','technical_estimate')
    }
    const result=measurePhase4GaitMetric(metric,{events:walking.events,rhythm:walking.rhythm,distance:null})
    if(result.value===null)return reject(metric==='M05'?'F04':'F07','precise_events',result.failureReason??'精确事件条件不足。')
    const lowRate=frameRate(input.analysis)<15
    return done(result.value,`${result.method}_engineering_event_estimate`,'needs_review',[
      ...result.conditions,'事件来自 C9 工程筛选，尚未独立确认；该值不计入原指标正式成功率。',
      ...(lowRate?['低帧率增大事件量化误差，未据此宣称准确率提高。']:[])],'C','technical_estimate')
  }
  if(['M06','M07','M08','M09','M10','M11','M12','M14'].includes(input.metric)){
    if(!selectedInterval)return reject('F06','motion_phase','没有从真实运动信号形成任务区间。')
    const start=selectedInterval.sourceStartTimestamp,end=selectedInterval.sourceEndTimestamp
    let walkingForKinematics:WalkingEvidenceSplit|null=null
    if(['M06','M07','M08','M10'].includes(input.metric)){
      const walking=splitWalkingEvidence(input.analysis,start,end);walkingForKinematics=walking
      const translates=(walking.displacementBodyScales??0)>=.25&&(walking.linearity??0)>=.55
      if(!walking.sideViewSupported||!translates)return reject('F05','walking_protocol','未形成侧面连续水平前进行走证据；该判断不依赖步频。')
    }
    if(input.metric==='M06'||input.metric==='M07'){
      if(nearLeft===null){
        const failures:Phase5Failure[]=[
          nearSideCondition!,
          {code:'F07',stage:'complete_cycles',detail:'尚未绑定经独立确认的同侧完整步态周期；双侧局部二维角度范围仅作为 B 层代理保留。'},
        ]
        return phase51Failure(input,failures,{...common,manualInputRequired:true,diagnosticConditions:failures,
          rejectedMethods:failures.map(failure=>({method:failure.stage,reason:failure.detail}))})
      }
      const side=nearLeft as boolean
      const feature:MotionFeatureId=input.metric==='M06'?(side?'left_knee_angle_deg':'right_knee_angle_deg'):(side?'left_hip_angle_deg':'right_hip_angle_deg')
      if(input.phase52Stage==='E2_interval'){
        const legacy=rangeIn(cache,feature,start,end)
        return legacy===null?reject('F03','kinematics','真实运动区间内角度样本不足。'):done(legacy,
          input.metric==='M06'?'e2_local_knee_p95_p05':'e2_local_hip_p95_p05','needs_review',['E2 只验证区间一致性，保留 Phase 5.1 局部分位范围公式。'],'C','local_kinematic_proxy')
      }
      const direction=input.forward??(walkingForKinematics?.horizontalDirection==='right'?1:walkingForKinematics?.horizontalDirection==='left'?-1:null)
      const confirmed=input.confirmedGaitEvents??[]
      const cycles=input.metric==='M06'?cycleRanges(cache,feature,confirmed,side?'left':'right'):
        direction?signedHipCycleRanges(input,confirmed,side,direction):[]
      const formal=mean(cycles)
      if(formal!==null)return done(formal,input.metric==='M06'?'m06_same_side_cycle_mean_rom':'m07_signed_same_side_cycle_mean_rom','research_candidate',
        [`按 ${cycles.length} 个独立人工确认的完整同侧接触周期分别求 max−min 后取均值。`,'二维投影角，不是三维临床关节角。'],'B','formal_metric')
      const local=rangeIn(cache,feature,start,end)
      if(local===null)return reject('F03','kinematics','真实运动区间内角度样本不足。')
      return done(local,input.metric==='M06'?'local_knee_p95_p05_proxy':'local_unsigned_hip_p95_p05_proxy','needs_review',
        ['未形成两个可靠同侧接触边界；这里只显示局部运动学代理，不计作原指标成功。'],'C','local_kinematic_proxy')
    }
    if(input.metric==='M08'){
      if(nearLeft===null){
        const failures:Phase5Failure[]=[nearSideCondition!]
        if(!input.forward)failures.push({code:'F05',stage:'forward_axis',detail:'前进方向尚未确认；躯干轴相对图像竖直方向的变化仍作为 B 层信息保留。'})
        return phase51Failure(input,failures,{...common,manualInputRequired:true,diagnosticConditions:failures,
          rejectedMethods:failures.map(failure=>({method:failure.stage,reason:failure.detail}))})
      }
      if(input.phase52Stage==='E2_interval'){
        const legacy=medianIn(cache,'trunk_angle_deg',start,end)
        return legacy===null?reject('F03','trunk','躯干轴样本不足。'):done(legacy,'e2_bilateral_trunk_axis_median','needs_review',['E2 只验证区间一致性，保留 Phase 5.1 双侧躯干轴。'],'C','technical_estimate')
      }
      const direction=input.forward??(walkingForKinematics?.horizontalDirection==='right'?1:walkingForKinematics?.horizontalDirection==='left'?-1:null)
      if(!direction)return reject('F05','forward_axis','无法从任务或行进证据确认前进方向；不默认使用屏幕正方向。',true)
      const value=medianIn(cache,(nearLeft as boolean)?'left_trunk_angle_deg':'right_trunk_angle_deg',start,end)
      return value===null?reject('F03','trunk','近镜侧肩髋轴样本不足。'):done(value*direction,'m08_near_side_forward_signed_median','research_candidate',['使用近镜侧肩髋轴、画面竖直轴和已确认前进方向。'],'B','formal_metric')
    }
    if(input.metric==='M09'||input.metric==='M12'){
      const value=rangeIn(cache,'trunk_center_x',start,end)
      return value===null?reject('F03','trunk_sway','躯干中心样本不足。'):done(value,input.metric==='M09'?'fixed_scale_front_walk_trunk_sway':'fixed_scale_static_stand_trunk_sway','needs_review',['使用固定参考躯干尺度；二维投影待独立参考验证。'],'C','technical_estimate')
    }
    if(input.metric==='M10'){
      if(nearLeft===null){
        const failures:Phase5Failure[]=[nearSideCondition!]
        if(input.groundLineY===null||input.groundLineY===undefined)failures.push({code:'F08',stage:'ground_line',detail:'缺少经画面核对的地线。'})
        if(!(input.confirmedGaitEvents??[]).length)failures.push({code:'F07',stage:'swing_interval',detail:'没有独立确认的同侧 TO→IC 摆动区间。'})
        return phase51Failure(input,failures,{...common,manualInputRequired:true,diagnosticConditions:failures,
          rejectedMethods:failures.map(failure=>({method:failure.stage,reason:failure.detail}))})
      }
      if(input.groundLineY===null||input.groundLineY===undefined)return reject('F08','ground_line','缺少经画面核对的地线。',true)
      const side=nearLeft as boolean,expected=side?'LEFT':'RIGHT',confirmed=(input.confirmedGaitEvents??[]).filter(event=>event.side===expected).sort((a,b)=>a.time-b.time)
      const swings=confirmed.flatMap((event,index)=>event.eventType==='TO'?confirmed.slice(index+1).find(next=>next.eventType==='IC')?[{start:event.time,end:confirmed.slice(index+1).find(next=>next.eventType==='IC')!.time}]:[]:[])
      if(swings.length){
        const values=swings.flatMap(swing=>{const result=measureM10Proxy(input.analysis,{startSeconds:swing.start,endSeconds:swing.end,nearLeft:side,groundLineY:input.groundLineY!});return result.value===null?[]:[result.value]})
        if(values.length)return done(Math.max(...values),'m10_confirmed_same_side_swing_leg_ratio','research_candidate',[
          `仅使用 ${values.length} 个独立确认的同侧摆动期，并按近侧髋—膝—踝二维腿长归一化。`],'B','formal_metric')
      }
      const result=measureM10Proxy(input.analysis,{startSeconds:start,endSeconds:end,nearLeft:side,groundLineY:input.groundLineY})
      return result.value===null?reject('F03','foot_clearance',result.reason,true):done(result.value,'local_toe_height_leg_ratio_proxy','needs_review',[
        result.reason,'没有独立确认的同侧 TO→IC 摆动期；这里只显示局部足尖高度代理，不计作原 M10 正式结果。'],'C','local_kinematic_proxy')
    }
    if(input.metric==='M11'){
      if(!input.userConfirmedProtocol)return reject('F05','seated_reach_protocol','双侧触及需要人工确认正面固定机位、对称目标、相同起点和支撑条件。',true)
      const trunkVertical=rangeIn(cache,'trunk_center_y',start,end),trunkAngle=rangeIn(cache,'trunk_angle_deg',start,end)
      if(trunkVertical===null||trunkAngle===null||trunkVertical>.3||trunkAngle>20)return reject('F05','seated_reach_protocol','躯干变化过大，不能确认是稳定坐位下的双侧独立触及。')
      const left=input.phase52Stage==='E2_interval'?rangeIn(cache,'left_wrist_relative_x',start,end):reachRange2d(cache,'left',start,end)
      const right=input.phase52Stage==='E2_interval'?rangeIn(cache,'right_wrist_relative_x',start,end):reachRange2d(cache,'right',start,end)
      if(left===null||right===null||left+right<=0)return reject('F03','bilateral_reach','双侧腕触及变化不足。')
      return done(200*Math.abs(left-right)/(left+right),input.phase52Stage==='E2_interval'?'e2_horizontal_wrist_range_asymmetry':'m11_bilateral_2d_reach_asymmetry','needs_review',
        [input.phase52Stage==='E2_interval'?'E2 只验证区间一致性，保留 Phase 5.1 水平腕范围。':'按腕相对肩的二维位移范围计算；需复核两侧目标和起点一致。'],'C',input.phase52Stage==='E2_interval'?'technical_estimate':'formal_metric')
    }
    if(input.metric==='M14'){
      if(nearLeft===null){
        const failures:Phase5Failure[]=[nearSideCondition!]
        if(!input.forward)failures.push({code:'F05',stage:'forward_axis',detail:'坐位前伸方向尚未确认。'})
        if(!input.stableBaseline?.confirmed)failures.push({code:'F06',stage:'stable_baseline',detail:'尚未人工确认稳定坐位基线；双侧腕局部轨迹仍作为 B 层信息保留。'})
        return phase51Failure(input,failures,{...common,manualInputRequired:true,diagnosticConditions:failures,
          rejectedMethods:failures.map(failure=>({method:failure.stage,reason:failure.detail}))})
      }
      if(input.phase52Stage==='E2_interval'){
        const legacy=rangeIn(cache,(nearLeft as boolean)?'left_wrist_relative_x':'right_wrist_relative_x',start,end)
        return legacy===null?reject('F03','forward_reach','近侧腕变化不足。'):done(legacy,'e2_horizontal_wrist_range','needs_review',['E2 只验证区间一致性，保留 Phase 5.1 水平范围。'],'C','technical_estimate')
      }
      if(!input.forward)return reject('F05','forward_axis','坐位前伸缺少经画面核对的前方轴。',true)
      const side=(nearLeft as boolean)?'left':'right',explicit=input.stableBaseline
      const validExplicit=explicit?.confirmed&&explicit.startSeconds>=start&&explicit.endSeconds>explicit.startSeconds&&explicit.endSeconds<end
      const baseline=validExplicit?{start:explicit!.startSeconds,end:explicit!.endSeconds}:detectStableBaseline(cache,side,start,end)
      if(!baseline)return reject('F06','stable_baseline','没有形成可复核的稳定坐位基线；未使用动作区间前 15% 代替。',true)
      const value=forwardReach(cache,side,baseline.start,baseline.end,end,input.forward)
      return value===null?reject('F03','forward_reach','稳定基线或其后的真实前伸样本不足。'):done(value,
        validExplicit?'m14_confirmed_stable_baseline_forward_reach_ratio':'m14_detected_stable_baseline_candidate','needs_review',[
          `${validExplicit?'人工确认':'自动候选'}稳定基线 ${baseline.start.toFixed(3)}–${baseline.end.toFixed(3)} 秒；沿已确认前方轴取后续最大前伸。`,
          ...(validExplicit?[]:['自动稳定基线仍需人工复核，未升级为正式结果。'])],'C',validExplicit?'formal_metric':'technical_estimate')
    }
  }
  if(input.metric==='M13'){
    if(!selectedInterval)return reject('F06','standing_phase','没有检测到连续静站区间。')
    const value=selectedInterval.sourceEndTimestamp-selectedInterval.sourceStartTimestamp
    if(input.scheme!=='B5_user_inputs'||!input.userConfirmedProtocol||!input.endReason)return done(value,'visible_standing_interval_candidate','needs_review',['需确认支撑条件和结束原因后才能形成正式测量。'],'C')
    return {...done(value,'confirmed_standing_interval','research_candidate',[`结束原因：${input.endReason}`],coverage>=.95?'A':'B','formal_metric'),manualInputRequired:true}
  }
  if(input.metric==='M16'){
    const measured=measureM16Trials(input.bimanualTrials??[])
    if(measured.value===null)return phase51Failure(input,measured.reasons.map((detail,index)=>({code:'F07' as const,stage:`bimanual_trial_${index+1}`,detail})),{
      ...common,manualInputRequired:true,rejectedMethods:measured.reasons.map(detail=>({method:'bimanual_onset',reason:detail}))})
    return {...done(measured.value,'m16_confirmed_bilateral_onset_median','research_candidate',[
      `使用 ${measured.validTrials} 次同一提示后的左右腕实际启动时间差中位数。`,...measured.reasons],'B','formal_metric'),manualInputRequired:true}
  }
  if(input.metric==='M20'){
    const trials=input.reactionTrials??[]
    if(!trials.length)return reject('F08','reaction_trials','缺少真实刺激出现和实体响应事件；不会从人体动作反推刺激时刻。',true)
    const reviewed=reviewTrialTiming(input.analysis,[...trials]),eligible=reviewed.filter(trial=>trial.status==='eligible')
    if(eligible.length<2)return phase51Failure(input,[{code:'F07',stage:'reaction_timing',detail:'至少需要两次经确认且计时质量合格的绿灯实体响应。'},
      ...reviewed.filter(trial=>trial.status!=='eligible').map(trial=>({code:'F07' as const,stage:`reaction_${trial.id}`,detail:trial.reason}))],{
      ...common,manualInputRequired:true,rejectedMethods:reviewed.map(trial=>({method:trial.id,reason:trial.reason}))})
    const values=eligible.map(trial=>(trial.response!.observed-trial.stimulus!.observed)*1000).sort((a,b)=>a-b),middle=Math.floor(values.length/2)
    const value=values.length%2?values[middle]:(values[middle-1]+values[middle])/2
    return {...done(value,'m20_confirmed_stimulus_button_response_median','research_candidate',[
      `使用 ${eligible.length} 次真实可见刺激与经人工确认的实体按钮响应；未用腕部接近代替按键。`],'B','formal_metric'),manualInputRequired:true}
  }
  const marks=input.marks??[]
  if(!marks.length)return reject('F11','task_events','没有真实提示、动作边界或人工事件，不能可靠生成该指标。',true)
  const directional=['M14'].includes(input.metric)
  if(directional&&!input.forward)return reject('F05','forward_axis','该指标需要先确认动作前方轴。',true)
  if((input.metric==='M18'||input.metric==='M19')&&marks.length===2&&!input.eventCountConfirmed)return reject('F08','event_count',
    input.metric==='M18'?'未确认换步次数；没有换步标注不等于零步。':'未确认碰撞次数；没有接触标注不等于零碰撞。',true)
  const measured=reviewMetric(input.metric,input.analysis,marks,nearLeft??true,input.forward??1)
  if(!measured.reading)return reject('F13','metric',measured.reason,true)
  return {...done(measured.reading.value,'reviewed_task_events','research_candidate',['使用人工核对的真实任务事件。'],'B','formal_metric'),manualInputRequired:true,manualEventMarkersUsed:true,intervalSource:'reviewed_marks',
    secondaryValue:measured.reading.count??null,secondaryUnit:input.metric==='M18'?'steps':input.metric==='M19'?'collisions':null}
}

