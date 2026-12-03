import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import { frameIssues, qualityOf, type AnalysisSetup, type AnalyzedFrame } from '../src/features/motorAssessment/videoAnalysis/videoQualityChecker'
import { recommendWindow, walkingDirection } from '../src/features/motorAssessment/catalog/walkingTracks'
import { detectContacts, readGait, type FootContact, type GaitEvidence } from '../src/features/motorAssessment/catalog/gaitDetection'
import { extractGaitSignals, type GaitSignalSample } from '../src/features/motorAssessment/experiments/gaitSignals'
import { assessWalkingDirection } from '../src/features/motorAssessment/experiments/walkingDirectionResearch'
import { detectResearchEvents, productionEventBaseline, type GaitEventMethod, type ResearchGaitEvent } from '../src/features/motorAssessment/experiments/gaitEventResearch'
import { estimateResearchRhythm, productionRhythmBaseline, type RhythmEstimate, type RhythmMethod } from '../src/features/motorAssessment/experiments/rhythmResearch'
import { refineResearchEvents, type EventRefinementMethod } from '../src/features/motorAssessment/experiments/eventRefinement'
import { selectRhythmEstimate, type RhythmSelectionMethod } from '../src/features/motorAssessment/experiments/adaptiveRhythm'
import { computeExperimentalGaitMetric } from '../src/features/motorAssessment/experiments/metricDependencies'
import { evaluateAnnotatedEvents, summarizeOutputAudit, exactMedian, type EventReference } from '../src/features/motorAssessment/experiments/phase4Evaluation'
import { inspectMetricQuality } from '../src/features/motorAssessment/experiments/qualityRecovery'
import { phase4MetricDependencies } from '../src/features/motorAssessment/experiments/metricExecutionResearch'
import type { Id } from '../src/features/motorAssessment/catalog/demoScoringProfile'

const root = process.cwd(), docs = path.join(root, 'docs/assessment')
const rawRoot = path.join(root, '.npm-cache/stage86-phase2/preprocessing/raw')
const videoRoot = path.join(root, '.npm-cache/stage82-real-videos')
const figureRoot = path.join(root, 'docs/figures/stage86-phase4')
const ptsRoot = path.join(docs, 'phase4-annotation-pts')
fs.mkdirSync(figureRoot, { recursive: true }); fs.mkdirSync(ptsRoot, { recursive: true })

type MetricId = 'M02' | 'M03' | 'M04' | 'M05'
type RawFile = {
  model: 'lite' | 'full' | 'heavy'; scheme: string; video: string; videoSha256: string; modelSha256: string; delegate: 'GPU' | 'CPU'
  metadata: VideoAnalysis['metadata']; quality: VideoAnalysis['quality']; frames: AnalyzedFrame[]; gait: GaitEvidence | null
  readings: Partial<Record<MetricId, { reading: { value: number } | null; reason: string; steps: number }>>
  direction: string; window: { start: number; end: number }; initMs: number; endToEndMs: number
  raw: { time: number; inferenceMs: number }[]; cleanup: Record<string, boolean>
}
type Group = 'A_standard_side_walk' | 'B_difficult_side_walk' | 'C_other_view_walk' | 'D_non_walking_task' | 'E_abnormal_or_corrupt' | 'F_unconfirmed'
type Classification = { group: Group; eligible: boolean; action: string; view: string; conditions: string }

const classifications: Record<string, Classification> = {
  'LJMU-side-bright-walk.mp4': { group: 'A_standard_side_walk', eligible: true, action: '侧面直线行走', view: '固定侧面', conditions: '较亮、全身可见' },
  'LJMU-side-left-walk.mp4': { group: 'A_standard_side_walk', eligible: true, action: '侧面反方向直线行走', view: '固定侧面', conditions: '蓝墙、全身可见' },
  'LJMU-side-walk.mp4': { group: 'B_difficult_side_walk', eligible: true, action: '侧面直线行走', view: '固定侧面', conditions: '较暗、主体较小' },
  'side-crop.mp4': { group: 'B_difficult_side_walk', eligible: true, action: '短段侧面直线行走', view: '固定侧面', conditions: '双脚重叠' },
  'side-walk.mp4': { group: 'B_difficult_side_walk', eligible: true, action: '远景侧面直线行走', view: '固定侧面', conditions: '主体远、可用点少' },
  'LJMU-front-walk.mp4': { group: 'C_other_view_walk', eligible: false, action: '正面来向行走', view: '正面', conditions: '走近后出画' },
  'LJMU-oblique-45deg.mp4': { group: 'C_other_view_walk', eligible: false, action: '斜向行走', view: '约45度', conditions: '透视与尺度变化' },
  'exit-or-distance.mp4': { group: 'C_other_view_walk', eligible: false, action: '远离镜头行走', view: '斜后方', conditions: '逐渐出画' },
  'occlusion-crop.mp4': { group: 'E_abnormal_or_corrupt', eligible: false, action: '裁切动作', view: '异常裁切', conditions: '足部缺失' },
}
const nonWalking = new Set(['bilateral-arms-front-upper-view.mp4', 'cone-weave-fast.mp4', 'fitnessscape-squat.webm', 'front.mp4',
  'LED-physical-button-protocol-negative.mp4', 'seated-arms-object-side.mp4', 'side-full.mp4', 'skhulile-lunge.webm', 'standing.mp4',
  'taco-fleur-jacks.webm', 'UDDGait-TUG-dualtask-excerpt.mp4'])
const baseName = (value: string) => value.replaceAll('\\', '/').split('/').at(-1)!
function classify(video: string): Classification {
  const name = baseName(video)
  return classifications[name] ?? (nonWalking.has(name)
    ? { group: 'D_non_walking_task', eligible: false, action: '非侧面直线步行任务', view: '非适用', conditions: '协议负样本' }
    : { group: 'F_unconfirmed', eligible: false, action: '未确认', view: '未确认', conditions: '证据不足' })
}

const load = <T>(file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as T
function loadModel(model: RawFile['model']) {
  const directory = path.join(rawRoot, model, 'V0_production'), map = new Map<string, RawFile>()
  if (!fs.existsSync(directory)) return map
  for (const name of fs.readdirSync(directory).filter(value => value.endsWith('.json'))) {
    const raw = load<RawFile>(path.join(directory, name)); map.set(raw.video, raw)
  }
  return map
}
const models = { lite: loadModel('lite'), full: loadModel('full'), heavy: loadModel('heavy') }, full = models.full
const setup: AnalysisSetup = { task: 'walk_10m', metric: 'M02', nearSide: 'left', hand: 'right', lightPoint: null, buttonPoint: null }
const signOf = (direction: string): 1 | -1 | null => direction === 'right' ? 1 : direction === 'left' ? -1 : null
const frameRate = (frames: readonly AnalyzedFrame[]) => frames.length > 1 ? (frames.length - 1) / (frames.at(-1)!.time - frames[0].time) : 0
const subset = (analysis: VideoAnalysis, start: number, end: number) => analysis.frames.filter(frame => frame.time >= start && frame.time <= end)
const clampWindow = (analysis: VideoAnalysis, window: { start: number; end: number }) => ({
  start: Math.max(analysis.frames[0]?.time ?? 0, window.start), end: Math.min(analysis.frames.at(-1)?.time ?? 0, window.end),
})
function signalWindow(analysis: VideoAnalysis, start: number, end: number) {
  const first = Math.max(0, analysis.frames.findIndex(frame => frame.time >= start))
  const frames = subset(analysis, start, end)
  return { frames, samples: extractGaitSignals(frames, analysis.metadata.width, analysis.metadata.height, first), first }
}

function rebuildForWalking(raw: RawFile, points: readonly (readonly AnalyzedFrame['points'][number])[]) {
  const frames = raw.frames.map((frame, index) => {
    const recomputed = frameIssues(points[index], points[index].length ? 1 : 0, setup, raw.metadata.width / raw.metadata.height)
    const preserved = frame.issues.filter(issue => issue === 'multiple' || issue === 'scene_change')
    return { ...frame, points: points[index], issues: [...new Set([...recomputed, ...preserved])] }
  })
  return { metadata: raw.metadata, frames, delegate: raw.delegate,
    quality: qualityOf(raw.metadata, setup.task, frames, raw.quality.rejectedTimestamps, true) } satisfies VideoAnalysis
}

type Failure = { stage: 'protocol' | 'direction' | 'event' | 'rhythm' | 'metric' | 'quality'; code: string; detail: string; metric?: string }
type MetricRow = { metric: MetricId; value: number | null; status: 'research_candidate' | 'needs_review' | 'unmeasurable'; method: string; reason: string; eventCount: number }
const emptyMetric = (metric: MetricId, reason: string): MetricRow => ({ metric, value: null, status: 'unmeasurable', method: 'none', reason, eventCount: 0 })
function storedMetric(raw: RawFile, metric: MetricId): MetricRow {
  const result = raw.readings?.[metric], value = result?.reading?.value ?? null
  return { metric, value, status: value === null ? 'unmeasurable' : raw.gait?.grade === 'C' ? 'needs_review' : 'research_candidate',
    method: value === null ? 'none' : raw.gait?.path ?? 'production', reason: result?.reason ?? '生产链没有执行该指标。', eventCount: raw.gait?.events.length ?? 0 }
}
function productionMetrics(evidence: GaitEvidence | null): MetricRow[] {
  return (['M02', 'M03', 'M04', 'M05'] as const).map(metric => {
    if (!evidence) return emptyMetric(metric, '生产方向无法确认，事件模块未运行。')
    const result = readGait(metric, evidence, null), value = result.reading?.value ?? null
    return { metric, value, status: value === null ? 'unmeasurable' : evidence.grade === 'C' ? 'needs_review' : 'research_candidate',
      method: value === null ? 'none' : evidence.path ?? 'production', reason: result.reason, eventCount: evidence.events.length }
  })
}
function researchMetrics(events: readonly ResearchGaitEvent[], rhythm: RhythmEstimate | null): MetricRow[] {
  return (['M02', 'M03', 'M04', 'M05'] as const).map(metric => {
    const result = computeExperimentalGaitMetric(metric, { events, rhythm: metric === 'M02' ? rhythm : null, distanceMeters: null })
    return { metric, value: result.value, status: result.status, method: result.method, reason: result.failureReason ?? '', eventCount: result.eventCount }
  })
}
function researchEvidence(events: readonly ResearchGaitEvent[], fps: number): GaitEvidence {
  const contacts: FootContact[] = events.filter(event => event.accepted && event.eventType === 'IC').map((event, index) => ({
    eventId: `phase4-${index}`, side: event.side === 'UNKNOWN' ? 'left' : event.side, eventType: 'initial_contact',
    timestamp: event.time, sourceFrame: event.sourceFrame, confidence: 'B', x: 0, y: 0,
    identity: event.side === 'UNKNOWN' ? 'UNKNOWN' : 'known', issue: event.side === 'UNKNOWN' ? '研究候选侧别未知' : undefined,
  }))
  return { events: contacts, grade: contacts.length >= 2 && events.every(event => event.side !== 'UNKNOWN') ? 'B' : 'C',
    reason: contacts.length < 2 ? 'C6 连续 IC 候选不足。' : events.some(event => event.side === 'UNKNOWN') ? 'C6 存在未知侧别。' : '',
    coverage: 1, fps, path: 'contact' }
}

function failures(metrics: MetricRow[], moduleFailures: Failure[]) {
  const metricFailures = metrics.filter(metric => metric.value === null).map(metric => ({ stage: 'metric' as const,
    code: `${metric.metric}_unmeasurable`, detail: metric.reason, metric: metric.metric }))
  const all = [...moduleFailures, ...metricFailures]
  const first = [...moduleFailures, ...metricFailures.filter(failure => failure.metric === 'M02')][0] ?? null
  return { first, all }
}

function row(raw: RawFile, baseline: string, intervalMode: 'auto_product', window: { start: number; end: number },
  directionMethod: string, direction: string, eventMethod: string, eventCandidates: number, rhythmMethod: string,
  rhythm: RhythmEstimate | null, metrics: MetricRow[], moduleFailures: Failure[], extra: Record<string, unknown> = {}) {
  const failure = failures(metrics, moduleFailures)
  return { video: raw.video, videoSha256: raw.videoSha256, model: raw.model, group: classify(raw.video).group,
    eligible: classify(raw.video).eligible, baseline, intervalMode, start: window.start, end: window.end,
    directionMethod, direction, eventMethod, eventCandidates, rhythmMethod,
    rhythm: rhythm?.cadenceStepsPerMinute ?? null, rhythmStatus: rhythm?.evidenceLevel ?? 'unmeasurable', metrics,
    m02: metrics[0].value, m02Status: metrics[0].status, firstFailure: failure.first, allFailures: failure.all,
    manualEventMarkersUsed: false, independentlyValidatedWithinError: null, finalValueKnownWrong: null, ...extra }
}

function runBaseline(raw: RawFile, baseline: 'B0_production_exact' | 'B1_unified_production' | 'B2_direction_only' |
  'B3_event_only' | 'B4_rhythm_only' | 'B5_dependency_only' | 'B6_combined') {
  const analysis = raw as unknown as VideoAnalysis
  if (baseline === 'B0_production_exact') {
    const directWindow = clampWindow(analysis, recommendWindow(analysis)), directFrames = subset(analysis, directWindow.start, directWindow.end)
    const directDirection = walkingDirection(directFrames), directSign = signOf(directDirection)
    const directEvidence = directSign ? detectContacts(analysis, directWindow.start, directWindow.end, directSign) : null
    const directRhythm = productionRhythmBaseline(directFrames, raw.metadata.width, raw.metadata.height, frameRate(directFrames))
    return row(raw, baseline, 'auto_product', directWindow, 'production_direct', directDirection, 'C0_production', directEvidence?.events.length ?? 0,
      'R0_production', directRhythm, productionMetrics(directEvidence), directSign ? [] : [
        { stage: 'direction', code: 'production_direction_unknown', detail: '当前生产方向未知。' }], { modelEndToEndMs: raw.endToEndMs })
  }
  const window = clampWindow(analysis, recommendWindow(analysis)), frames = subset(analysis, window.start, window.end)
  const productionDirection = walkingDirection(frames), productionSign = signOf(productionDirection)
  const productionEvidence = productionSign ? detectContacts(analysis, window.start, window.end, productionSign) : null
  const productionRhythm = productionRhythmBaseline(frames, raw.metadata.width, raw.metadata.height, frameRate(frames))
  if (baseline === 'B1_unified_production') {
    const metrics = productionMetrics(productionEvidence)
    return row(raw, baseline, 'auto_product', window, 'D0_production', productionDirection, 'C0_production', productionEvidence?.events.length ?? 0,
      'R0_production', productionRhythm, metrics, productionSign ? [] : [{ stage: 'direction', code: 'production_direction_unknown', detail: '生产方向未知。' }])
  }
  const directionEvidence = baseline === 'B2_direction_only' || baseline === 'B6_combined'
    ? assessWalkingDirection(analysis, window.start, window.end, 'D4_metric_specific', 'M02') : null
  const direction = directionEvidence?.direction ?? productionDirection, sign = signOf(direction)
  const signal = signalWindow(analysis, window.start, window.end)
  const rMethods = (['R1_adaptive_peaks', 'R2_autocorrelation', 'R3_dft', 'R4_multi_signal_consistency', 'R5_fusion'] as const)
  const researchRhythms = rMethods.map(method => estimateResearchRhythm(signal.samples, method))
  const r5 = researchRhythms.find(value => value.method === 'R5_fusion') ?? null
  const useResearchEvent = baseline === 'B3_event_only' || baseline === 'B6_combined'
  const c6 = useResearchEvent && sign ? detectResearchEvents(signal.samples, 'C6_multi_signal', sign) : null
  const refined = baseline === 'B6_combined' && sign ? refineResearchEvents(signal.samples, sign, r5, 'C12_selected_combination') : null
  const eventList = refined?.events ?? c6?.events ?? []
  const adaptive = baseline === 'B6_combined' ? selectRhythmEstimate('S4_conflict_review', productionRhythm, researchRhythms) : null
  let metrics: MetricRow[], selectedRhythm: RhythmEstimate | null = productionRhythm
  if (baseline === 'B2_direction_only') metrics = sign && directionEvidence?.straightWalkSupported ? productionMetrics(detectContacts(analysis, window.start, window.end, sign))
    : (['M02', 'M03', 'M04', 'M05'] as const).map(metric => emptyMetric(metric, 'D4 未确认固定侧面直线行走。'))
  else if (baseline === 'B3_event_only') metrics = productionMetrics(productionSign ? researchEvidence(eventList, frameRate(frames)) : null)
  else if (baseline === 'B4_rhythm_only') {
    metrics = productionMetrics(productionEvidence); selectedRhythm = r5
    metrics[0] = r5?.cadenceStepsPerMinute !== null && r5?.cadenceStepsPerMinute !== undefined
      ? { metric: 'M02', value: r5.cadenceStepsPerMinute, status: r5.evidenceLevel === 'needs_review' ? 'needs_review' : 'research_candidate',
        method: 'R5_fusion', reason: r5.reason, eventCount: 0 } : emptyMetric('M02', r5?.reason ?? 'R5 不可用。')
  } else if (baseline === 'B5_dependency_only') metrics = researchMetrics(productionSign ? productionEventBaseline(analysis, window.start, window.end, productionSign).events : [], productionRhythm)
  else {
    selectedRhythm = adaptive?.selected ?? null
    const rhythmAllowed = selectedRhythm?.cadenceStepsPerMinute !== null && selectedRhythm?.cadenceStepsPerMinute !== undefined
    // Direction may remain unknown for M02, but a side-looking projection alone is insufficient:
    // D4 must still confirm a translating, scale-stable straight-walk segment.
    const protocolAccepted = !!directionEvidence?.straightWalkSupported && rhythmAllowed
    metrics = protocolAccepted ? researchMetrics(eventList, selectedRhythm) : (['M02', 'M03', 'M04', 'M05'] as const)
      .map(metric => emptyMetric(metric, 'D4 未确认固定侧面直线行走。'))
    if (adaptive?.status === 'needs_review' && metrics[0].value !== null) metrics[0] = { ...metrics[0], status: 'needs_review', reason: adaptive.reason }
  }
  const moduleFailures: Failure[] = []
  if ((baseline === 'B2_direction_only' || baseline === 'B6_combined') && !directionEvidence?.straightWalkSupported && !(baseline === 'B6_combined' && direction === 'unknown' && directionEvidence?.sideViewSupported)) {
    moduleFailures.push({ stage: 'protocol', code: 'side_straight_not_confirmed', detail: directionEvidence?.reason ?? '协议未确认。' })
  }
  if (useResearchEvent && !sign) moduleFailures.push({ stage: 'event', code: 'event_not_run_direction_unknown', detail: '方向未知，精确事件模块未执行。' })
  else if (useResearchEvent && !eventList.length) moduleFailures.push({ stage: 'event', code: 'no_refined_events', detail: refined?.reason ?? c6?.reason ?? '事件不足。' })
  if ((baseline === 'B4_rhythm_only' || baseline === 'B6_combined') && !selectedRhythm?.cadenceStepsPerMinute) {
    moduleFailures.push({ stage: 'rhythm', code: 'no_rhythm', detail: selectedRhythm?.reason ?? '节律不可用。' })
  }
  return row(raw, baseline, 'auto_product', window, directionEvidence?.method ?? 'D0_production', direction,
    refined?.method ?? c6?.method ?? 'C0_production', refined?.rawCandidates.length ?? c6?.candidates.length ?? productionEvidence?.events.length ?? 0,
    adaptive?.method ?? selectedRhythm?.method ?? 'R0_production', selectedRhythm, metrics, moduleFailures, {
      straightWalkSupported: directionEvidence?.straightWalkSupported ?? (productionSign !== null), sideViewSupported: directionEvidence?.sideViewSupported ?? null,
      sideProjectionMedian: directionEvidence?.sideProjectionMedian ?? null, sideProjectionUpperQuartile: directionEvidence?.sideProjectionUpperQuartile ?? null,
      scaleRatio: directionEvidence?.scaleRatio ?? null,
    })
}

type DevAnnotation = {
  sourcePathOrUrl: string
  sourceHash: string
  annotatorId: string
  independence: string
  events: { sourceTimestampSeconds: number; eventType: 'IC' | 'TO'; side: 'left' | 'right' | 'UNKNOWN' }[]
}

const writeJson = (name: string, value: unknown) => fs.writeFileSync(path.join(docs, name), `${JSON.stringify(value, null, 2)}\n`)
const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return `"${text.replaceAll('"', '""')}"`
}
function writeCsv<T extends object>(name: string, rows: readonly T[]) {
  const columns = [...new Set(rows.flatMap(value => Object.keys(value)))]
  const body = [columns.map(csvCell).join(','), ...rows.map(value => {
    const record = value as Record<string, unknown>
    return columns.map(column => csvCell(record[column])).join(',')
  })]
  fs.writeFileSync(path.join(docs, name), `${body.join('\n')}\n`)
}
const sha256 = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const metricIds = Array.from({ length: 20 }, (_, index) => `M${String(index + 1).padStart(2, '0')}`) as Id[]
const baselines = ['B0_production_exact', 'B1_unified_production', 'B2_direction_only', 'B3_event_only',
  'B4_rhythm_only', 'B5_dependency_only', 'B6_combined'] as const
const eventMethods = ['C0_production', 'C1_heel_position', 'C2_toe_position', 'C3_ankle_position',
  'C4_position_velocity', 'C5_motion_state', 'C6_multi_signal', 'C7_prominence', 'C8_phase_cluster',
  'C9_adaptive_interval', 'C10_motion_transition', 'C11_evidence_score', 'C12_selected_combination'] as const
const rhythmMethods = ['R0_production', 'R1_adaptive_peaks', 'R2_autocorrelation', 'R3_dft',
  'R4_multi_signal_consistency', 'R5_fusion'] as const
const selectionMethods = ['S0_production', 'S1_improved', 'S2_production_then_improved',
  'S3_multi_candidate', 'S4_conflict_review'] as const

const baselineRows = [...full.values()].flatMap(raw => baselines.map(baseline => runBaseline(raw, baseline)))
const baselineAudit = baselines.map(baseline => {
  const rows = baselineRows.filter(row => row.baseline === baseline).map(row => ({ eligible: row.eligible, value: row.m02,
    status: row.m02Status, manualEventMarkersUsed: row.manualEventMarkersUsed,
    independentlyValidatedWithinError: row.independentlyValidatedWithinError, finalValueKnownWrong: row.finalValueKnownWrong }))
  return { baseline, ...summarizeOutputAudit(rows) }
})
const b0b1 = [...full.values()].map(raw => {
  const b0 = baselineRows.find(row => row.video === raw.video && row.baseline === 'B0_production_exact')!
  const b1 = baselineRows.find(row => row.video === raw.video && row.baseline === 'B1_unified_production')!
  return { video: raw.video, sha256: raw.videoSha256, b0Window: [b0.start, b0.end], b1Window: [b1.start, b1.end],
    windowEqual: Math.abs(b0.start - b1.start) < 1e-9 && Math.abs(b0.end - b1.end) < 1e-9,
    b0Direction: b0.direction, b1Direction: b1.direction, directionEqual: b0.direction === b1.direction,
    b0M02: b0.m02, b1M02: b1.m02, m02Equal: b0.m02 === b1.m02 ||
      (b0.m02 !== null && b1.m02 !== null && Math.abs(b0.m02 - b1.m02) < 1e-9) }
})
const historicalStoredProduction = [...full.values()].map(raw => {
  const b0 = baselineRows.find(row => row.video === raw.video && row.baseline === 'B0_production_exact')!
  const stored = storedMetric(raw, 'M02')
  return { video: raw.video, storedWindow: raw.window, currentWindow: [b0.start, b0.end], storedDirection: raw.direction,
    currentDirection: b0.direction, storedM02: stored.value, currentM02: b0.m02,
    directionEqual: raw.direction === b0.direction,
    m02Equal: stored.value === b0.m02 || (stored.value !== null && b0.m02 !== null && Math.abs(stored.value - b0.m02) < 1e-9) }
})

const annotations = load<DevAnnotation[]>(path.join(docs, 'STAGE_8_6_PHASE3_DEV_ANNOTATIONS.json'))
const annotationInterval = (annotation: DevAnnotation, raw: RawFile) => annotation.sourcePathOrUrl.endsWith('LJMU-side-bright-walk.mp4')
  ? [{ start: 0, end: 2.3 }] : [{ start: 0, end: raw.frames.at(-1)?.time ?? 0 }]
const eventRows: Record<string, unknown>[] = [], eventDiagnostics: Record<string, unknown>[] = []
const rhythmRows: Record<string, unknown>[] = [], selectionRows: Record<string, unknown>[] = []
for (const annotation of annotations) {
  const raw = [...full.values()].find(value => value.videoSha256 === annotation.sourceHash)
  if (!raw) continue
  const analysis = raw as unknown as VideoAnalysis, intervals = annotationInterval(annotation, raw)
  const window = intervals[0], frames = subset(analysis, window.start, window.end)
  const direction = walkingDirection(frames), sign = signOf(direction), signal = signalWindow(analysis, window.start, window.end)
  const productionRhythm = productionRhythmBaseline(frames, raw.metadata.width, raw.metadata.height, frameRate(frames))
  const improved = rhythmMethods.slice(1).map(method => estimateResearchRhythm(signal.samples, method))
  const rhythmByMethod = [productionRhythm, ...improved]
  const references: EventReference[] = annotation.events.map(event => ({ time: event.sourceTimestampSeconds,
    eventType: event.eventType, side: event.side }))
  const referenceIc = references.filter(event => event.eventType === 'IC').sort((a, b) => a.time - b.time)
  const referenceCadence = referenceIc.length > 1 ? 60 / exactMedian(referenceIc.slice(1).map((event, index) => event.time - referenceIc[index].time))! : null
  for (const method of rhythmByMethod) rhythmRows.push({ video: raw.video, method: method.method,
    intervalStart: window.start, intervalEnd: window.end, cadence: method.cadenceStepsPerMinute,
    developmentReferenceCadence: referenceCadence,
    absoluteError: method.cadenceStepsPerMinute !== null && referenceCadence !== null ? Math.abs(method.cadenceStepsPerMinute - referenceCadence) : null,
    status: method.evidenceLevel, harmonicAmbiguity: method.harmonicAmbiguity, reason: method.reason,
    independentAccuracy: 'BLOCKED' })
  for (const method of selectionMethods) {
    const selected = selectRhythmEstimate(method, productionRhythm, improved)
    selectionRows.push({ video: raw.video, method, selectedMethod: selected.selected?.method ?? null,
      cadence: selected.selected?.cadenceStepsPerMinute ?? null, status: selected.status, reason: selected.reason,
      developmentReferenceCadence: referenceCadence, independentAccuracy: 'BLOCKED' })
  }
  for (const method of eventMethods) {
    let candidates: ResearchGaitEvent[] = [], rawCandidates: ResearchGaitEvent[] = [], reason: string | null = null
    if (!sign) reason = `direction_${direction}`
    else if (method === 'C0_production') {
      const result = productionEventBaseline(analysis, window.start, window.end, sign); candidates = result.events; rawCandidates = result.candidates
    } else if (method.startsWith('C1_') || method.startsWith('C2_') || method.startsWith('C3_') ||
      method.startsWith('C4_') || method.startsWith('C5_') || method.startsWith('C6_')) {
      const result = detectResearchEvents(signal.samples, method as Exclude<GaitEventMethod, 'C0_production'>, sign)
      candidates = result.events; rawCandidates = result.candidates
    } else {
      const result = refineResearchEvents(signal.samples, sign,
        improved.find(value => value.method === 'R5_fusion') ?? null, method as EventRefinementMethod)
      candidates = result.events; rawCandidates = result.rawCandidates
    }
    const evaluation = evaluateAnnotatedEvents({ references, candidates, annotatedIntervals: intervals,
      moduleExecuted: sign !== null, notExecutedReason: reason })
    for (const type of evaluation) eventRows.push({ video: raw.video, method, eventType: type.eventType,
      moduleExecuted: type.moduleExecuted, notExecutedReason: type.notExecutedReason, annotatedIntervals: type.interval,
      conditional: type.conditional, endToEnd: type.endToEnd, independentAccuracy: 'BLOCKED' })
    for (const candidate of rawCandidates) {
      const sample = signal.samples.reduce((best, value, index) => Math.abs(value.time - candidate.time) < Math.abs(signal.samples[best].time - candidate.time) ? index : best, 0)
      const nearest = signal.samples[sample]
      eventDiagnostics.push({ video: raw.video, method, time: candidate.time, sourceFrame: candidate.sourceFrame,
        eventType: candidate.eventType, side: candidate.side, accepted: candidate.accepted, rejectionReason: candidate.rejectionReason,
        evidence: candidate.evidence, left: nearest?.left ?? null, right: nearest?.right ?? null,
        horizontalFootSeparation: nearest?.horizontalFootSeparation ?? null,
        nearestDevelopmentReferenceError: references.length ? Math.min(...references.map(reference => Math.abs(reference.time - candidate.time))) : null })
    }
  }
}

const qualityRows = [...full.values()].filter(raw => classify(raw.video).eligible).flatMap(raw => metricIds.map(metric => {
  const result = inspectMetricQuality(raw as unknown as VideoAnalysis, metric, true)
  return { video: raw.video, metric, usableFrames: result.usableFrames, softMissingFrames: result.softMissingFrames,
    hardBreakFrames: result.hardBreakFrames, longestUsableSpan: result.longestUsableSpan, repairedFrames: result.repairedFrames, note: result.note }
}))

const b6Rows = baselineRows.filter(row => row.baseline === 'B6_combined' && row.eligible)
const metricResults = phase4MetricDependencies.map(dependency => {
  const automatic = dependency.metric === 'M02' || dependency.metric === 'M03' || dependency.metric === 'M04' || dependency.metric === 'M05'
    ? b6Rows.map(row => row.metrics.find(metric => metric.metric === dependency.metric)).filter(Boolean) as MetricRow[] : []
  return { ...dependency, evaluatedVideos: dependency.metric >= 'M02' && dependency.metric <= 'M10' ? b6Rows.length : 0,
    numericOutputs: automatic.filter(value => value.value !== null).length,
    researchCandidates: automatic.filter(value => value.value !== null && value.status === 'research_candidate').length,
    needsReview: automatic.filter(value => value.value !== null && value.status === 'needs_review').length,
    independentValidation: 'BLOCKED', note: dependency.metric === 'M01' ? '没有与躯干过线事件绑定的实测距离，未计算。' :
      dependency.metric >= 'M06' && dependency.metric <= 'M10' ? '本轮只审计独立依赖；没有人工周期/地线/机位标记，不输出数值。' :
      dependency.metric > 'M10' ? '不应被侧面步行全局阻断；需各自任务协议与人工标记。' : '按 B6 研究链路执行。' }
})

const modelRows = (Object.keys(models) as RawFile['model'][]).flatMap(model => [...models[model].values()].map(raw => {
  const result = runBaseline(raw, 'B6_combined')
  return { model, video: raw.video, videoSha256: raw.videoSha256, sourceFrames: raw.frames.length,
    firstPts: raw.frames[0]?.time ?? null, lastPts: raw.frames.at(-1)?.time ?? null, modelEndToEndMs: raw.endToEndMs,
    m02: result.m02, m02Status: result.m02Status, protocolAccepted: result.m02 !== null && !result.eligible,
    split: 'development_used', independentAccuracy: 'BLOCKED' }
}))

const pathsFile = path.join(root, '.npm-cache/stage84-diagnostics/after/paths.json')
const categorizedPaths = Object.entries(load<Record<string, string>>(pathsFile)).filter(([relative]) => relative.includes('/'))
const uniquePaths = [...new Map(categorizedPaths.map(entry => [entry[1], entry])).values()]
type PublicManifestEntry = { file: string; sourceFile: string; credit: string; source: string; scope: string; duration: string; sha256: string }
const publicEntries = load<PublicManifestEntry[]>(path.join(videoRoot, 'PUBLIC_VIDEO_MANIFEST.json'))
const publicByHash = new Map(publicEntries.map(value => [value.sha256, value]))
const datasetManifest = uniquePaths.map(([relative, expectedHash]) => {
  const file = path.join(videoRoot, relative), raw = [...full.values()].find(value => value.videoSha256 === expectedHash)
  const actualHash = fs.existsSync(file) ? sha256(file) : null, publicEntry = publicByHash.get(expectedHash)
  const sourceGroup = publicEntry?.credit.includes('LJMU') ? 'LJMU-P1' : publicEntry?.credit.split(',')[0] ?? 'repository-generated-test'
  return { file: relative, sha256: expectedHash, actualSha256: actualHash, hashMatches: actualHash === expectedHash,
    source: publicEntry?.source ?? 'repository-local-test-fixture', license: publicEntry?.credit ?? 'repository-local-test-fixture',
    sourceGroup, subjectGroup: sourceGroup, action: classify(relative).action, view: classify(relative).view,
    conditions: classify(relative).conditions, frameRate: raw ? frameRate(raw.frames) : null,
    durationSeconds: raw?.frames.at(-1)?.time ?? null, split: 'development_used', frozenTest: false }
})
const pendingPublicDatasets = [
  { name: 'Health&Gait', url: 'https://zenodo.org/records/14039922', license: 'CC BY 4.0', status: 'BLOCKED_DNS', note: '官方样例下载尝试失败：无法解析 zenodo.org；未计入样本。' },
  { name: 'Human Gait Videos', url: 'https://data.mendeley.com/datasets/xt8vk4n3mv/1', license: 'CC BY 4.0', status: 'NOT_DOWNLOADED' },
  { name: 'DissabledGait', url: 'https://data.mendeley.com/datasets/v6hy35ydch/2', license: 'CC BY 4.0', status: 'NOT_DOWNLOADED' },
  { name: 'LIVE-GaitNeuroKids', url: 'https://zenodo.org/records/19162582', license: 'CC BY 4.0', status: 'BLOCKED_DNS' },
  { name: 'GaHu', url: 'https://data.mendeley.com/datasets/gprg4s73v4/1', license: 'CC BY 4.0', status: 'NOT_DOWNLOADED' },
]

const cacheAudit = [...full.values()].map(raw => {
  const actual = datasetManifest.find(value => value.sha256 === raw.videoSha256)
  const ptsPairs = raw.frames.map((frame, index) => ({ frame: index, pts: frame.time, inferenceMs: raw.raw[index]?.inferenceMs ?? null }))
  fs.writeFileSync(path.join(ptsRoot, `${raw.videoSha256}.json`), `${JSON.stringify({ video: raw.video,
    videoSha256: raw.videoSha256, model: raw.model, frames: ptsPairs }, null, 2)}\n`)
  return { video: raw.video, storedHash: raw.videoSha256, actualHash: actual?.actualSha256 ?? null,
    hashMatches: actual?.hashMatches ?? null, frameCount: raw.frames.length, timingCount: raw.raw.length,
    ptsCountMatches: raw.frames.length === raw.raw.length,
    ptsMismatchCount: raw.frames.filter((frame, index) => raw.raw[index] && Math.abs(frame.time - raw.raw[index].time) > 1e-9).length }
})
const basenameHashGroups = new Map<string, Set<string>>()
for (const [relative, hash] of categorizedPaths) {
  const key = baseName(relative), set = basenameHashGroups.get(key) ?? new Set<string>(); set.add(hash); basenameHashGroups.set(key, set)
}
const cacheCollisionAudit = [...basenameHashGroups].filter(([, hashes]) => hashes.size > 1).map(([name, hashes]) => ({ name, hashes: [...hashes] }))
const preservationSource = [...full.values()][0]
const rebuilt = preservationSource ? rebuildForWalking(preservationSource, preservationSource.frames.map(frame => frame.points)) : null
const rebuildPreservationAudit = preservationSource ? preservationSource.frames.flatMap((frame, index) =>
  frame.issues.filter(issue => issue === 'multiple' || issue === 'scene_change').filter(issue => !rebuilt!.frames[index].issues.includes(issue))
).length : null

const result = { generatedAt: new Date().toISOString(), phase: '8.6-phase4', productionIntegrated: false,
  independentAccuracy: 'BLOCKED', frozenTestVideos: 0, baselineRows, baselineAudit, b0b1, historicalStoredProduction,
  eventRows, eventDiagnostics, rhythmRows, selectionRows, qualityRows, metricResults, modelRows,
  cacheAudit, cacheCollisionAudit, rebuildPreservationLostIssues: rebuildPreservationAudit,
  dataset: { actualUniqueFiles: datasetManifest.length, eligibleSideWalkVideos: datasetManifest.filter(value => classify(value.file).eligible).length,
    distinctSourceGroups: new Set(datasetManifest.map(value => value.sourceGroup)).size, frozenTestVideos: 0,
    manifest: datasetManifest, pendingPublicDatasets },
  limitations: ['开发标注不是独立真值', '没有冻结测试集', '没有独立 TO 标注', '公开数据扩容下载被 DNS 阻断',
    '没有压力板或同步接触参考', '本阶段研究代码未接入生产默认路径'] }
writeJson('STAGE_8_6_PHASE4_RESULTS.json', result)
writeCsv('STAGE_8_6_PHASE4_RESULTS.csv', baselineRows.map(row => ({ recordType: 'baseline', ...row,
  metrics: row.metrics, firstFailure: row.firstFailure, allFailures: row.allFailures })))
writeCsv('STAGE_8_6_PHASE4_DATASET_MANIFEST.csv', datasetManifest)
writeCsv('STAGE_8_6_PHASE4_METRIC_RESULTS.csv', metricResults)
writeJson('STAGE_8_6_PHASE4_EVENT_DIAGNOSTICS.json', eventDiagnostics)

const eventFigureRows = eventRows.filter(row => String(row.video).endsWith('LJMU-side-bright-walk.mp4') && row.eventType === 'IC')
const bars = eventFigureRows.map((row, index) => {
  const endToEnd = row.endToEnd as { candidates: number; truePositive: number }
  const height = Math.min(180, endToEnd.candidates * 9), x = 45 + index * 55
  return `<rect x="${x}" y="${220 - height}" width="32" height="${height}" fill="#2f7d6d"/><text x="${x + 16}" y="240" text-anchor="middle" font-size="10">${row.method}</text><text x="${x + 16}" y="${210 - height}" text-anchor="middle" font-size="10">${endToEnd.truePositive}/${endToEnd.candidates}</text>`
}).join('')
fs.writeFileSync(path.join(figureRoot, 'event_refinement_counts.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="270"><rect width="100%" height="100%" fill="white"/><text x="20" y="25" font-size="16">开发标注：匹配 IC / 候选 IC（不是独立准确率）</text>${bars}</svg>`)
const rhythmFigureRows = rhythmRows.filter(row => String(row.video).endsWith('LJMU-side-bright-walk.mp4'))
const rhythmBars = rhythmFigureRows.map((row, index) => {
  const error = typeof row.absoluteError === 'number' ? row.absoluteError : 0, height = Math.min(170, error * 4), x = 60 + index * 90
  return `<rect x="${x}" y="${220 - height}" width="45" height="${height}" fill="#d58b3a"/><text x="${x + 22}" y="240" text-anchor="middle" font-size="11">${row.method}</text><text x="${x + 22}" y="${210 - height}" text-anchor="middle" font-size="10">${typeof row.absoluteError === 'number' ? row.absoluteError.toFixed(1) : 'NA'}</text>`
}).join('')
fs.writeFileSync(path.join(figureRoot, 'rhythm_development_error.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="270"><rect width="100%" height="100%" fill="white"/><text x="20" y="25" font-size="16">开发标注节律绝对误差（steps/min；非独立验证）</text>${rhythmBars}</svg>`)

console.log(JSON.stringify({ baselineRows: baselineRows.length, eventRows: eventRows.length,
  rhythmRows: rhythmRows.length, metricRows: metricResults.length, qualityRows: qualityRows.length,
  modelRows: modelRows.length, datasetUnique: datasetManifest.length, frozenTestVideos: 0,
  b6Audit: baselineAudit.find(value => value.baseline === 'B6_combined'),
  obliqueB6: baselineRows.find(row => row.baseline === 'B6_combined' && row.video.endsWith('LJMU-oblique-45deg.mp4')),
  sideCropEventReferences: eventRows.find(row => row.video.endsWith('side-crop.mp4') && row.method === 'C6_multi_signal' && row.eventType === 'IC'),
}, null, 2))
