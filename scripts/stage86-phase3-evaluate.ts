import fs from 'node:fs'
import path from 'node:path'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import { frameIssues, qualityOf, type AnalysisSetup, type AnalyzedFrame } from '../src/features/motorAssessment/videoAnalysis/videoQualityChecker'
import { recommendWindow, walkingDirection } from '../src/features/motorAssessment/catalog/walkingTracks'
import { detectContacts, readGait, type GaitEvidence } from '../src/features/motorAssessment/catalog/gaitDetection'
import { processKeypoints } from '../src/features/motorAssessment/experiments/keypointProcessing'
import { trackIdentity, type IdentityScheme } from '../src/features/motorAssessment/experiments/identityTracking'
import { metricSegments, type RecoveryScheme } from '../src/features/motorAssessment/experiments/segmentRecovery'
import { extractGaitSignals, featureSeries, type GaitSignalSample } from '../src/features/motorAssessment/experiments/gaitSignals'
import { detectResearchEvents, productionEventBaseline, type GaitEventExperimentResult, type GaitEventMethod } from '../src/features/motorAssessment/experiments/gaitEventResearch'
import { estimateResearchRhythm, productionRhythmBaseline, type RhythmEstimate, type RhythmMethod } from '../src/features/motorAssessment/experiments/rhythmResearch'
import { assessWalkingDirection, type DirectionMethod } from '../src/features/motorAssessment/experiments/walkingDirectionResearch'
import { computeExperimentalGaitMetric, metricDependencyMatrix } from '../src/features/motorAssessment/experiments/metricDependencies'

const root = process.cwd()
const rawRoot = path.join(root, '.npm-cache/stage86-phase2/preprocessing/raw')
const docs = path.join(root, 'docs/assessment')
const figures = path.join(root, 'docs/figures/stage86-phase3')
fs.mkdirSync(docs, { recursive: true }); fs.mkdirSync(figures, { recursive: true })
const setup: AnalysisSetup = { task: 'stand_quiet', metric: 'M02', nearSide: 'left', hand: 'right', lightPoint: null, buttonPoint: null }

type RawFile = {
  model: 'lite' | 'full' | 'heavy'; scheme: string; video: string; videoSha256: string; modelSha256: string; delegate: 'GPU' | 'CPU'
  metadata: VideoAnalysis['metadata']; quality: VideoAnalysis['quality']; frames: AnalyzedFrame[]; gait: GaitEvidence | null
  readings: Record<string, { reading: { value: number } | null; reason: string; steps: number }>; direction: string; window: { start: number; end: number }
  initMs: number; endToEndMs: number; raw: { inferenceMs: number }[]; cleanup: Record<string, boolean>
}
type Group = 'A_standard_side_walk' | 'B_difficult_side_walk' | 'C_other_view_walk' | 'D_non_walking_task' | 'E_abnormal_or_corrupt' | 'F_unconfirmed'
type Classification = { group: Group; visualBasis: string; eligible: ('M02' | 'M03' | 'M04' | 'M05')[] }

const classifications: Record<string, Classification> = {
  'LJMU-side-bright-walk.mp4': { group: 'A_standard_side_walk', visualBasis: '固定侧面、全身可见、直线连续行走', eligible: ['M02', 'M03', 'M04', 'M05'] },
  'LJMU-side-left-walk.mp4': { group: 'A_standard_side_walk', visualBasis: '固定侧面、反方向直线连续行走', eligible: ['M02', 'M03', 'M04', 'M05'] },
  'LJMU-side-walk.mp4': { group: 'B_difficult_side_walk', visualBasis: '固定侧面直走，但主体较小且画面较暗', eligible: ['M02', 'M03', 'M04', 'M05'] },
  'side-crop.mp4': { group: 'B_difficult_side_walk', visualBasis: '固定侧面短片，脚部重叠明显', eligible: ['M02', 'M03', 'M04', 'M05'] },
  'side-walk.mp4': { group: 'B_difficult_side_walk', visualBasis: '固定侧面远景直走，仅少量帧满足足部质量', eligible: ['M02', 'M03', 'M04', 'M05'] },
  'LJMU-front-walk.mp4': { group: 'C_other_view_walk', visualBasis: '正面/来向行走，不适用侧面足部事件链', eligible: [] },
  'LJMU-oblique-45deg.mp4': { group: 'C_other_view_walk', visualBasis: '约 45° 斜向行走，透视与深度变化', eligible: [] },
  'exit-or-distance.mp4': { group: 'C_other_view_walk', visualBasis: '远离镜头并逐渐出画，不是固定侧面直走', eligible: [] },
  'occlusion-crop.mp4': { group: 'E_abnormal_or_corrupt', visualBasis: '足部严重裁切，且内容并非连续行走', eligible: [] },
}
const nonWalking = new Set(['bilateral-arms-front-upper-view.mp4', 'cone-weave-fast.mp4', 'fitnessscape-squat.webm', 'front.mp4',
  'LED-physical-button-protocol-negative.mp4', 'seated-arms-object-side.mp4', 'side-full.mp4', 'skhulile-lunge.webm', 'standing.mp4',
  'taco-fleur-jacks.webm', 'UDDGait-TUG-dualtask-excerpt.mp4'])
const baseName = (video: string) => video.replaceAll('\\', '/').split('/').at(-1)!
function classify(video: string): Classification {
  const name = baseName(video)
  return classifications[name] ?? (nonWalking.has(name)
    ? { group: 'D_non_walking_task', visualBasis: '视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务', eligible: [] }
    : { group: 'F_unconfirmed', visualBasis: '现有画面证据不足以确认任务', eligible: [] })
}

const load = <T>(file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as T
function loadModel(model: RawFile['model']) {
  const directory = path.join(rawRoot, model, 'V0_production')
  const map = new Map<string, RawFile>()
  if (!fs.existsSync(directory)) return map
  for (const name of fs.readdirSync(directory).filter(name => name.endsWith('.json'))) {
    const raw = load<RawFile>(path.join(directory, name)); map.set(raw.video, raw)
  }
  return map
}
const models = { lite: loadModel('lite'), full: loadModel('full'), heavy: loadModel('heavy') }
const full = models.full
const eligibleVideos = [...full.keys()].filter(video => ['A_standard_side_walk', 'B_difficult_side_walk'].includes(classify(video).group))
const references = load<{ video: string; pts: number; side: 'left' | 'right'; independent: boolean; annotator: string; occlusion?: string; dispute?: string }[]>(path.join(docs, 'STAGE85_REFERENCE.json'))

function rebuild(raw: RawFile, points: readonly (readonly AnalyzedFrame['points'][number])[], uncertain = new Set<number>()): VideoAnalysis {
  const frames = raw.frames.map((frame, index) => {
    const usable = uncertain.has(index) ? points[index].map((point, joint) => joint >= 23 ? null : point) : points[index]
    return { ...frame, points: usable, issues: frameIssues(usable, usable.length ? 1 : 0, setup, raw.metadata.width / raw.metadata.height) }
  })
  return { metadata: raw.metadata, frames, delegate: raw.delegate,
    quality: qualityOf(raw.metadata, setup.task, frames, raw.quality.rejectedTimestamps, true) }
}

function applyIdentity(raw: RawFile, scheme: IdentityScheme) {
  const processed = processKeypoints(raw.frames.map(frame => ({ time: frame.time, points: frame.points,
    hardBreak: frame.issues.some(issue => issue === 'absent' || issue === 'multiple' || issue === 'scene_change') })), { method: 'K0_raw' })
  if (scheme === 'I0_local') return { analysis: rebuild(raw, processed.frames.map(frame => frame.processedPoints)), uncertain: 0 }
  const tracked = trackIdentity(processed.frames.map(frame => ({ time: frame.time, points: frame.processedPoints, hardBreak: frame.hardBreak })), scheme)
  const uncertain = new Set(tracked.frames.flatMap((frame, index) => frame.corrected === 'uncertain' ? [index] : []))
  return { analysis: rebuild(raw, tracked.correctedPoints, uncertain), uncertain: uncertain.size }
}

function clampWindow(analysis: VideoAnalysis, window: { start: number; end: number }) {
  const first = analysis.frames[0]?.time ?? 0, last = analysis.frames.at(-1)?.time ?? first
  return { start: Math.max(first, window.start), end: Math.min(last, window.end) }
}

function selectSegment(analysis: VideoAnalysis, outer: { start: number; end: number }, scheme: RecoveryScheme) {
  if (scheme === 'G0_global') return { ...outer, reason: '共同固定外区间' }
  const subset: VideoAnalysis = { ...analysis, frames: analysis.frames.filter(frame => frame.time >= outer.start && frame.time <= outer.end) }
  const segment = metricSegments(subset, 'M02', scheme)[0]
  return segment ? { start: segment.start, end: segment.end, reason: segment.reason } : null
}

function fps(frames: readonly AnalyzedFrame[]) {
  return frames.length > 1 ? (frames.length - 1) / (frames.at(-1)!.time - frames[0].time) : 0
}

function windowFrames(analysis: VideoAnalysis, start: number, end: number) {
  return analysis.frames.filter(frame => frame.time >= start && frame.time <= end)
}

function directionSign(direction: string): 1 | -1 | null { return direction === 'right' ? 1 : direction === 'left' ? -1 : null }

const classificationRows = [...full].map(([video, raw]) => ({ video, videoSha256: raw.videoSha256, ...classify(video),
  frames: raw.frames.length, duration: raw.metadata.duration, visualSource: '三张保留接触表逐格视觉复核 + 素材索引动作说明' }))

// Phase 3.0: controlled identity/segment ablations on the same Full raw points and common outer interval.
const controlledConfigs: { id: string; identity: IdentityScheme; segment: RecoveryScheme }[] = [
  { id: 'K0+I0+G0', identity: 'I0_local', segment: 'G0_global' }, { id: 'K0+I0+G1', identity: 'I0_local', segment: 'G1_longest' },
  { id: 'K0+I0+G2', identity: 'I0_local', segment: 'G2_metric_specific' }, { id: 'K0+I0+G3', identity: 'I0_local', segment: 'G3_metric_specific_review' },
  { id: 'K0+I1+G0', identity: 'I1_multiframe', segment: 'G0_global' }, { id: 'K0+I2+G0', identity: 'I2_bidirectional', segment: 'G0_global' },
  { id: 'K0+I3+G0', identity: 'I3_global_dp', segment: 'G0_global' },
]
const controlledRows: Record<string, unknown>[] = []
for (const video of eligibleVideos) {
  const raw = full.get(video)!, baseline = raw as unknown as VideoAnalysis
  const commonOuter = clampWindow(baseline, recommendWindow(baseline))
  for (const config of controlledConfigs) {
    const started = performance.now(), { analysis, uncertain } = applyIdentity(raw, config.identity)
    const selected = selectSegment(analysis, commonOuter, config.segment)
    const direction = walkingDirection(selected ? windowFrames(analysis, selected.start, selected.end) : [])
    const sign = directionSign(direction)
    const evidence = selected && sign ? detectContacts(analysis, selected.start, selected.end, sign) : null
    const rhythm = selected ? productionRhythmBaseline(windowFrames(analysis, selected.start, selected.end), raw.metadata.width, raw.metadata.height,
      fps(windowFrames(analysis, selected.start, selected.end))) : null
    controlledRows.push({ video, group: classify(video).group, config: config.id, keypoint: 'K0_raw', identity: config.identity, segment: config.segment,
      intervalMode: 'fixed_common_outer', outerStart: commonOuter.start, outerEnd: commonOuter.end,
      selectedStart: selected?.start ?? null, selectedEnd: selected?.end ?? null, direction, uncertainIdentityFrames: uncertain,
      candidateEvents: evidence?.events.length ?? 0, gaitGrade: evidence?.grade ?? null,
      rhythm: rhythm?.cadenceStepsPerMinute ?? null, m02: evidence ? readGait('M02', evidence, null).reading?.value ?? null : null,
      m03: null, m03Reason: '未提供与事件区间对应的实测米数。', runtimeMs: performance.now() - started,
      reason: selected ? evidence?.reason || rhythm?.reason || '' : '没有指标连续区间' })
  }
}

const cMethods: Exclude<GaitEventMethod, 'C0_production'>[] = ['C1_heel_position', 'C2_toe_position', 'C3_ankle_position', 'C4_position_velocity', 'C5_motion_state', 'C6_multi_signal']
const rMethods: Exclude<RhythmMethod, 'R0_production'>[] = ['R1_adaptive_peaks', 'R2_autocorrelation', 'R3_dft', 'R4_multi_signal_consistency', 'R5_fusion']
const eventRows: Record<string, unknown>[] = []
const rhythmRows: Record<string, unknown>[] = []
const signalRows: Record<string, unknown>[] = []

function matchDevelopment(events: GaitEventExperimentResult['events'], raw: RawFile) {
  const refs = references.filter(reference => reference.video === raw.videoSha256)
  if (!refs.length) return { references: 0, tp: null, fp: null, fn: null, note: '无开发标注' }
  const candidates = events.filter(event => event.eventType === 'IC')
  const used = new Set<number>(); let tp = 0
  for (const ref of refs) {
    const hit = candidates.map((event, index) => ({ event, index })).filter(({ event, index }) => !used.has(index) &&
      event.side === ref.side && Math.abs(event.time - ref.pts) <= .10).sort((a, b) => Math.abs(a.event.time - ref.pts) - Math.abs(b.event.time - ref.pts))[0]
    if (hit) { used.add(hit.index); tp++ }
  }
  return { references: refs.length, tp, fp: candidates.length - used.size, fn: refs.length - tp,
    note: '单人开发标注，±100 ms 工程窗口；不是独立准确率' }
}

for (const video of eligibleVideos) {
  const raw = full.get(video)!, analysis = raw as unknown as VideoAnalysis, window = clampWindow(analysis, recommendWindow(analysis))
  const frames = windowFrames(analysis, window.start, window.end)
  const samples = extractGaitSignals(frames, raw.metadata.width, raw.metadata.height)
  const direction = assessWalkingDirection(analysis, window.start, window.end, 'D1_robust_pelvis')
  const sign = directionSign(direction.direction)
  for (const feature of ['F1_heel_x', 'F2_toe_x', 'F3_ankle_x', 'F4_position_velocity', 'F5_knee_angle', 'F6_hip_angle', 'F7_horizontal_separation', 'F8_foot_distance_2d', 'F9_combined'] as const) {
    const values = featureSeries(samples, feature).filter(value => value.observed)
    signalRows.push({ video, group: classify(video).group, feature, observed: values.length, coverage: samples.length ? values.length / samples.length : 0,
      start: values[0]?.time ?? null, end: values.at(-1)?.time ?? null, sourcePts: true })
  }
  const baseline = sign ? productionEventBaseline(analysis, window.start, window.end, sign) : null
  if (baseline) eventRows.push({ video, group: classify(video).group, method: 'C0_production', ...matchDevelopment(baseline.events, raw),
    candidates: baseline.candidates.length, accepted: baseline.events.length, ic: baseline.events.filter(event => event.eventType === 'IC').length,
    to: 0, unknownSide: baseline.events.filter(event => event.side === 'UNKNOWN').length, status: baseline.status, reason: baseline.reason })
  for (const method of cMethods) {
    const started = performance.now()
    const result = sign ? detectResearchEvents(samples, method, sign) : null
    eventRows.push({ video, group: classify(video).group, method, ...(result ? matchDevelopment(result.events, raw) : { references: 0, tp: null, fp: null, fn: null, note: '方向未知' }),
      candidates: result?.candidates.length ?? 0, accepted: result?.events.length ?? 0,
      ic: result?.events.filter(event => event.eventType === 'IC').length ?? 0, to: result?.events.filter(event => event.eventType === 'TO').length ?? 0,
      unknownSide: result?.events.filter(event => event.side === 'UNKNOWN').length ?? 0, status: result?.status ?? 'unmeasurable',
      reason: result?.reason ?? '方向未知，精确事件候选未运行。', runtimeMs: performance.now() - started })
  }
  const baseRhythm = productionRhythmBaseline(frames, raw.metadata.width, raw.metadata.height, fps(frames))
  rhythmRows.push({ video, group: classify(video).group, ...baseRhythm })
  for (const method of rMethods) {
    const started = performance.now(), result = estimateResearchRhythm(samples, method)
    rhythmRows.push({ video, group: classify(video).group, ...result, runtimeMs: performance.now() - started })
  }
}

function eventsFor(result: GaitEventExperimentResult | null) { return result?.events ?? [] }
function pipeline(raw: RawFile, id: string, intervalMode: 'fixed_full_reference' | 'auto_product') {
  const analysis = raw as unknown as VideoAnalysis
  const referenceRaw = full.get(raw.video)!, referenceAnalysis = referenceRaw as unknown as VideoAnalysis
  const referenceWindow = clampWindow(analysis, recommendWindow(referenceAnalysis))
  const autoWindow = clampWindow(analysis, recommendWindow(analysis))
  let window = intervalMode === 'fixed_full_reference' ? referenceWindow : autoWindow
  if (id === 'P1_segment_only') window = selectSegment(analysis, window, 'G2_metric_specific') ?? window
  const directionMethod: DirectionMethod = ['P2_direction_only', 'P6_selected_combination'].includes(id) ? 'D4_metric_specific' : 'D0_production'
  const direction = assessWalkingDirection(analysis, window.start, window.end, directionMethod, 'M02')
  const sign = directionSign(direction.direction)
  const frames = windowFrames(analysis, window.start, window.end)
  const samples = extractGaitSignals(frames, raw.metadata.width, raw.metadata.height)
  const eventMethod = ['P3_precise_event_only', 'P6_selected_combination'].includes(id) ? 'C6_multi_signal' : 'C0_production'
  const rhythmMethod = ['P4_rhythm_only', 'P6_selected_combination'].includes(id) ? 'R5_fusion' : 'R0_production'
  const started = performance.now()
  const eventResult = !sign ? null : eventMethod === 'C0_production'
    ? productionEventBaseline(analysis, window.start, window.end, sign)
    : detectResearchEvents(samples, eventMethod, sign)
  const rhythmResult = rhythmMethod === 'R0_production'
    ? productionRhythmBaseline(frames, raw.metadata.width, raw.metadata.height, fps(frames))
    : estimateResearchRhythm(samples, rhythmMethod)
  const rhythmWithinEngineeringRange = rhythmResult.cadenceStepsPerMinute !== null &&
    rhythmResult.cadenceStepsPerMinute >= 40 && rhythmResult.cadenceStepsPerMinute <= 200
  const directionIndependentM02 = directionMethod === 'D4_metric_specific' && direction.direction === 'unknown' &&
    direction.sideViewSupported && rhythmWithinEngineeringRange
  const protocolAccepted = id === 'P0_baseline'
    ? sign !== null && direction.sideViewSupported
    : direction.straightWalkSupported || directionIndependentM02
  const metrics = (['M02', 'M03', 'M04', 'M05'] as const).map(metric => protocolAccepted
    ? computeExperimentalGaitMetric(metric, { events: eventsFor(eventResult), rhythm: metric === 'M02' ? rhythmResult : null, distanceMeters: null })
    : { metric, value: null, unit: metric === 'M02' ? 'steps/min' : metric === 'M03' ? 'm' : '%', status: 'unmeasurable', method: 'none',
      confidence: null, conditions: [], failureReason: '自动协议检查未确认固定侧面直线行走。', eventCount: 0 })
  const failures = [!protocolAccepted ? 'protocol_not_confirmed' : null, !sign && eventMethod !== 'C0_production' ? 'direction_unknown_for_precise_event' : null,
    eventResult?.events.length ? null : 'no_precise_events', rhythmResult.cadenceStepsPerMinute === null ? 'no_rhythm' : null,
    ...metrics.filter(metric => metric.value === null).map(metric => `${metric.metric}:${metric.failureReason}`)].filter(Boolean)
  return { video: raw.video, group: classify(raw.video).group, eligible: classify(raw.video).eligible.length > 0,
    pipeline: id, intervalMode, model: raw.model, start: window.start, end: window.end, directionMethod, direction: direction.direction,
    straightWalkSupported: direction.straightWalkSupported, sideViewSupported: direction.sideViewSupported,
    eventMethod, eventCandidates: eventResult?.candidates.length ?? 0, eventAccepted: eventResult?.events.length ?? 0,
    unknownSideEvents: eventResult?.events.filter(event => event.side === 'UNKNOWN').length ?? 0,
    rhythmMethod, rhythm: rhythmResult.cadenceStepsPerMinute, rhythmEvidence: rhythmResult.evidenceLevel,
    metrics, m02: metrics[0].value, m03: metrics[1].value, m04: metrics[2].value, m05: metrics[3].value,
    firstFailure: failures[0] ?? null, allFailures: failures, algorithmRuntimeMs: performance.now() - started,
    modelEndToEndMs: raw.endToEndMs, videoSha256: raw.videoSha256, modelSha256: raw.modelSha256,
    notes: '候选为工程实验输出；无独立足地真值时不报告准确率。' }
}

const pipelineIds = ['P0_baseline', 'P1_segment_only', 'P2_direction_only', 'P3_precise_event_only', 'P4_rhythm_only', 'P5_dependency_decoupling_only', 'P6_selected_combination']
const pipelineRows = [...full.values()].flatMap(raw => pipelineIds.map(id => pipeline(raw, id, 'auto_product')))
const modelRows: Record<string, unknown>[] = []
for (const model of ['lite', 'full', 'heavy'] as const) for (const video of eligibleVideos) {
  const raw = models[model].get(video)
  if (!raw) { modelRows.push({ model, video, available: false, reason: '该模型原始推理结果缺失' }); continue }
  modelRows.push({ ...pipeline(raw, 'P6_selected_combination', 'fixed_full_reference'), available: true })
  modelRows.push({ ...pipeline(raw, 'P6_selected_combination', 'auto_product'), available: true })
}

function polyline(values: { time: number; value: number; observed: boolean }[], start: number, span: number, min: number, max: number, color: string) {
  const segments: string[][] = [[]]
  values.forEach(value => {
    if (!value.observed || !Number.isFinite(value.value)) { if (segments.at(-1)!.length) segments.push([]); return }
    const x = 55 + (value.time - start) / span * 890, y = 250 - (value.value - min) / Math.max(1e-6, max - min) * 190
    segments.at(-1)!.push(`${x.toFixed(1)},${y.toFixed(1)}`)
  })
  return segments.filter(segment => segment.length > 1).map(segment => `<polyline points="${segment.join(' ')}" fill="none" stroke="${color}" stroke-width="1.6"/>`).join('')
}
function signalSvg(raw: RawFile) {
  const analysis = raw as unknown as VideoAnalysis, window = recommendWindow(analysis), frames = windowFrames(analysis, window.start, window.end)
  const samples = extractGaitSignals(frames, raw.metadata.width, raw.metadata.height)
  const features = ['F1_heel_x', 'F2_toe_x', 'F3_ankle_x', 'F7_horizontal_separation', 'F8_foot_distance_2d'] as const
  const series = features.map(feature => ({ feature, values: featureSeries(samples, feature) }))
  const finite = series.flatMap(item => item.values.filter(value => value.observed).map(value => value.value))
  const min = Math.min(...finite), max = Math.max(...finite), span = Math.max(.001, window.end - window.start)
  const colors = ['#dc2626', '#d97706', '#2563eb', '#059669', '#7c3aed']
  const sign = directionSign(assessWalkingDirection(analysis, window.start, window.end, 'D1_robust_pelvis').direction)
  const events = sign ? detectResearchEvents(samples, 'C6_multi_signal', sign).events : []
  const refs = references.filter(reference => reference.video === raw.videoSha256)
  const verticals = [...events.map(event => ({ time: event.time, color: '#0f766e', label: event.eventType })),
    ...refs.map(reference => ({ time: reference.pts, color: '#111827', label: 'DEV' }))]
    .map(item => `<line x1="${55 + (item.time - window.start) / span * 890}" y1="45" x2="${55 + (item.time - window.start) / span * 890}" y2="250" stroke="${item.color}" stroke-dasharray="4 3"/><text x="${57 + (item.time - window.start) / span * 890}" y="42" font-size="9">${item.label}</text>`).join('')
  const legend = features.map((feature, index) => `<text x="${55 + index * 170}" y="278" fill="${colors[index]}" font-size="12">${feature}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="300"><rect width="100%" height="100%" fill="white"/><text x="55" y="22" font-family="sans-serif" font-size="14">${baseName(raw.video)} · source PTS · C6/DEV overlay</text>${series.map((item, index) => polyline(item.values, window.start, span, min, max, colors[index])).join('')}${verticals}${legend}</svg>`
}
for (const video of eligibleVideos) fs.writeFileSync(path.join(figures, `${baseName(video).replace(/\.[^.]+$/, '')}-signals.svg`), signalSvg(full.get(video)!))

const summaryBy = (rows: Record<string, unknown>[], key: string) => Object.fromEntries([...new Set(rows.map(row => String(row[key])))].map(value => [value, rows.filter(row => String(row[key]) === value)]))
const eligibleP6 = pipelineRows.filter(row => row.pipeline === 'P6_selected_combination' && row.eligible)
const negativeP6 = pipelineRows.filter(row => row.pipeline === 'P6_selected_combination' && !row.eligible)
const outputRate = eligibleP6.filter(row => row.m02 !== null).length / eligibleP6.length
const falseAcceptance = negativeP6.filter(row => row.m02 !== null).length / negativeP6.length

const payload = { generatedAt: new Date().toISOString(), phase: '8.6-phase3', productionIntegrated: false,
  classification: classificationRows, correctedDenominators: { eligibleSideWalk: eligibleVideos.length, negative: classificationRows.length - eligibleVideos.length },
  labels: { independentGroundTruth: false, accuracyStatus: 'BLOCKED', reason: '现有 10 个 IC 均为单人开发标注；无独立双评者、压力板或同步参考。' },
  controlledRows, signalRows, eventRows, rhythmRows, pipelineRows, modelRows,
  summary: { p6EligibleM02OutputRate: outputRate, p6NegativeFalseAcceptanceRate: falseAcceptance,
    p6EligibleOutputs: eligibleP6.filter(row => row.m02 !== null).length, p6EligibleTotal: eligibleP6.length,
    p6NegativeAccepted: negativeP6.filter(row => row.m02 !== null).length, p6NegativeTotal: negativeP6.length },
  sources: { Hii: 'https://doi.org/10.3390/s23146489', Kim: 'https://doi.org/10.1371/journal.pone.0275878', PantzarCastilla: 'https://doi.org/10.1186/s12891-024-07853-9' } }
fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE3_RESULTS.json'), JSON.stringify(payload, null, 2))
const devAnnotations = [...new Set(references.map(reference => reference.video))].map(videoSha256 => {
  const raw = [...full.values()].find(item => item.videoSha256 === videoSha256)
  const rows = references.filter(reference => reference.video === videoSha256)
  return { schemaVersion: 1, videoId: videoSha256, subjectId: null, sourcePathOrUrl: raw?.video ?? 'unknown', sourceHash: videoSha256,
    annotatorId: rows[0]?.annotator ?? 'legacy-development-annotator', annotatorRole: 'development annotation migrated from stage 8.5',
    independence: 'development_only', createdAt: null, updatedAt: new Date().toISOString(),
    events: rows.map((reference, index) => ({ eventId: `${videoSha256.slice(0, 12)}-ic-${index + 1}`,
      sourceTimestampSeconds: reference.pts, eventType: 'IC', side: reference.side, certainty: 'probable',
      note: [reference.occlusion, reference.dispute].filter(Boolean).join('；') })), uncertainIntervals: [],
    notes: ['迁移自阶段 8.5 单人开发标注；没有 TO、独立双评者、压力板或同步参考，不作为准确率真值。'] }
})
fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE3_DEV_ANNOTATIONS.json'), JSON.stringify(devAnnotations, null, 2))

const csvRows = pipelineRows.flatMap(row => row.metrics.map((metric: Record<string, unknown>) => ({
  video: row.video, group: row.group, eligible: row.eligible, pipeline: row.pipeline, intervalMode: row.intervalMode, model: row.model,
  start: row.start, end: row.end, direction: row.direction, straightWalkSupported: row.straightWalkSupported,
  eventMethod: row.eventMethod, eventCandidates: row.eventCandidates, eventAccepted: row.eventAccepted, rhythmMethod: row.rhythmMethod,
  rhythm: row.rhythm, metric: metric.metric, value: metric.value, unit: metric.unit, status: metric.status, method: metric.method,
  confidence: metric.confidence, failureReason: metric.failureReason, firstFailure: row.firstFailure, allFailures: row.allFailures.join('|'),
  algorithmRuntimeMs: row.algorithmRuntimeMs, modelEndToEndMs: row.modelEndToEndMs, videoSha256: row.videoSha256, modelSha256: row.modelSha256,
})))
const columns = Object.keys(csvRows[0]), quote = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE3_RESULTS.csv'), '\uFEFF' + [columns.map(quote).join(','), ...csvRows.map(row => columns.map(column => quote(row[column as keyof typeof row])).join(','))].join('\n'))

const table = (headers: string[], rows: (string | number | null)[][]) => `|${headers.join('|')}|\n|${headers.map(() => '---').join('|')}|\n${rows.map(row => `|${row.map(value => String(value ?? '—').replaceAll('|', '\\|')).join('|')}|`).join('\n')}`
const pct = (value: number) => `${(value * 100).toFixed(1)}%`
const classificationTable = table(['视频', 'A–F 组', '视觉依据', 'M02–M05适用'], classificationRows.map(row => [baseName(row.video), row.group, row.visualBasis, row.eligible.join('、') || '否']))
const modelTable = table(['模型', '固定/自动', '样本', 'M02输出', '模型端到端ms', '首失败'], modelRows.map(row => [String(row.model), String(row.intervalMode ?? '—'), baseName(String(row.video)), row.m02 as number | null, row.modelEndToEndMs as number | null, String(row.firstFailure ?? row.reason ?? '—')]))
const eventSummary = table(['方法', '开发标注TP', 'FP', 'FN', '接受候选'], Object.entries(summaryBy(eventRows, 'method')).map(([method, rows]) => [method,
  rows.reduce((sum, row) => sum + (typeof row.tp === 'number' ? row.tp : 0), 0), rows.reduce((sum, row) => sum + (typeof row.fp === 'number' ? row.fp : 0), 0),
  rows.reduce((sum, row) => sum + (typeof row.fn === 'number' ? row.fn : 0), 0), rows.reduce((sum, row) => sum + Number(row.accepted), 0)]))
const rhythmSummary = table(['方法', '输出数/5', '中位步频', '需复核/不可测'], Object.entries(summaryBy(rhythmRows, 'method')).map(([method, rows]) => {
  const values = rows.map(row => row.cadenceStepsPerMinute).filter((value): value is number => typeof value === 'number')
  return [method, `${values.length}/5`, values.length ? median(values).toFixed(2) : '—', rows.filter(row => ['needs_review', 'unmeasurable'].includes(String(row.evidenceLevel))).length]
}))
const controlledSummary = table(['配置', 'M02输出/5', '平均不确定身份帧', '说明'], Object.entries(summaryBy(controlledRows, 'config')).map(([config, rows]) => [config,
  `${rows.filter(row => row.m02 !== null).length}/5`, (rows.reduce((sum, row) => sum + Number(row.uncertainIdentityFrames), 0) / rows.length).toFixed(1), '相同 Full/K0 原始点及共同外区间']))

fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE3_BASELINE_CORRECTION.md'), `# 阶段 8.6 Phase 3 基线修正\n\n## 结论\n\nPhase 2 把“可解码视频”误作步态分母。本轮逐格视觉复核后，20 个可解码唯一视频中仅 A/B 组 5 个属于固定侧面直线行走；其余 15 个是其他视角、非行走任务或严重裁切负样本。P6 在适用样本的 M02 工程输出率为 **${pct(outputRate)}**，负样本错误接受率为 **${pct(falseAcceptance)}**。这不是准确率：没有独立足地真值。\n\n${classificationTable}\n\n## 修正分母\n\n- 工程输出率分母：A+B = ${eligibleVideos.length}。\n- 错误接受率分母：C+D+E+F = ${classificationRows.length - eligibleVideos.length}。\n- M03 全部保持空值，因为公开片没有与首末有效事件对应的实测米数。\n- 现有 10 个 IC 是单人开发标注；独立准确率 **BLOCKED**。\n\n## K0/I/G 固定共同外区间消融\n\n${controlledSummary}\n\nG1–G3 可以在共同外区间内部选连续子段；“产品自动区间”另见结果 JSON/CSV，不与固定区间混算。不同文档中曾出现不同数值，根因是视频分类、模型、预处理方案、选区和指标依赖未同时固定；本轮每行都保存这些字段。\n\n## Lite / Full / Heavy 端到端\n\n${modelTable}\n\nside-walk.mp4 的 Lite/Heavy 两次缺口已在真实浏览器补跑，均为 65 帧、质量 C；未删除困难样本。\n`)

fs.writeFileSync(path.join(docs, 'STAGE_8_6_GAIT_SIGNAL_FEATURES.md'), `# 步态周期信号特征实验\n\n## 特征\n\n- F1/F2/F3：跟、趾、踝相对骨盆的水平方向位置，先按视频宽高转像素，再以投影腿长归一化。\n- F4：踝相对位置与基于真实源 PTS 的速度组合。\n- F5/F6：膝角和髋角的二维投影角。\n- F7/F8：双足绝对水平分离与二维分离，均不依赖左右标签次序。\n- F9：F7/F8 的身份不变组合。\n\n缺点、时间倒退或超过 150 ms 的间断不会被跨越。曲线位于 [docs/figures/stage86-phase3](../figures/stage86-phase3/)，叠加 C6 候选；有单人开发标注的样本另叠加 DEV 线。\n\n${table(['视频', '特征', '观测覆盖率'], signalRows.map(row => [baseName(String(row.video)), String(row.feature), pct(Number(row.coverage))]))}\n\n方法思想参考 [Hii et al. 2023](https://doi.org/10.3390/s23146489) 的髋足相对位置与峰谷，但没有照搬其滤波参数；位置/速度组合参考 [Kim et al. 2022](https://doi.org/10.1371/journal.pone.0275878)，其三维标记点输入与本项目二维 MediaPipe 点不等价。\n`)

fs.writeFileSync(path.join(docs, 'STAGE_8_6_GAIT_EVENT_EXPERIMENT.md'), `# 步态事件识别实验\n\nC0 是生产基线；C1–C3 分别使用跟、趾、踝相对骨盆峰谷；C4 加速度换向证据；C5 再要求摆动/支撑状态变化；C6 要求至少两个二维信号在 100 ms 开发窗口内一致。所有 C1–C6 均为 **research_candidate**，不称压力板真值，也不假设严格左右交替。IC 仅写作“初始接触候选”，不统一称“足跟着地”。\n\n${eventSummary}\n\n上表 TP/FP/FN 只针对两个有阶段 8.5 单人开发标注的样本，且仅含 IC、工程容差 ±100 ms；不得当作独立准确率。TO 没有参考标注。UNKNOWN 侧别不会进入 M05。\n`)

fs.writeFileSync(path.join(docs, 'STAGE_8_6_RHYTHM_ESTIMATION.md'), `# 周期信号与节律估计\n\nR0 是现有双足分离峰；R1 为自适应峰；R2 为连续区间内线性重采样后的自相关；R3 为 DFT，并显式检查半频/二倍频；R4 比较多个身份不变信号；R5 取一致候选融合。重采样仅发生在无长间断的连续段，保存源起止、源点数与重采样率。短视频、低幅信号、周期不一致或谐波不确定不会被强制输出。\n\n${rhythmSummary}\n\n节律峰是周期相位标志，不是精确 IC/TO。多方法一致也不等于真值。\n`)

fs.writeFileSync(path.join(docs, 'STAGE_8_6_WALKING_SEGMENT_DIRECTION.md'), `# 行走区间与方向实验\n\n- D0：生产首尾躯干位移。\n- D1：多帧稳健骨盆斜率、轨迹线性和尺度稳定。\n- D2：再检查局部窗口方向一致性。\n- D3：加入侧面投影证据。\n- D4：按指标决定是否必须知道方向。\n\nM02 的身份不变节律不因左右方向未知而单独失败，但仍必须确认“固定侧面直线行走”；M03–M05 的精确事件链保留更严格方向/侧别依赖。\n\n当前侧面投影比 0.38，以及方向未知时 40–200 steps/min 的节律守门范围，均是从现有公开成人开发样本得到的工程参数，只用于本阶段负样本拒绝实验；没有独立测试集，不是临床或普适拍摄阈值。朝向/远离镜头的视频即使呈周期也不会走“方向未知”例外。`)

fs.writeFileSync(path.join(docs, 'STAGE_8_6_METRIC_DEPENDENCY_MATRIX.md'), `# M01–M10 指标依赖矩阵\n\n${table(['指标', '关键点', '精确事件', '侧别', '距离', '方向', '校准', '最少事件', '技术替代', '不可替代条件'], metricDependencyMatrix.map(row => [row.metric, row.requiredPoints.join('、'), row.preciseEvents, row.sideLabels, row.distanceMeters, row.walkingDirection, row.calibration, row.minimumEvents, row.technicalAlternative, row.nonReplaceableRequirement]))}\n\nM02 同时报告“精确事件步频”和“节律估计”，不混名。M03 无距离即空值。M04 允许无侧别但真实、连续的接触事件，不允许以平均节律替代逐步间隔。M05 全局左右交换不改变绝对不对称值，但中途交换会改变分组并要求复核。M06–M10 不再被不相关的精确足地事件失败连带阻断。`)

fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE3_FINAL_REPORT.md'), `# 阶段 8.6 Phase 3 最终报告\n\n## 范围与状态\n\n完成步态事件、周期信号、方向和 M01–M10 依赖解耦的实验实现；**未集成生产默认链路**。A/B 适用样本 M02 工程输出率 ${pct(outputRate)}，C–F 负样本错误接受率 ${pct(falseAcceptance)}。独立准确率仍 **BLOCKED**。\n\n## 十个问题\n\n1. **样本是否重新分类？** 是，20 个可解码唯一视频分为 A=2、B=3、C=3、D=11、E=1、F=0。\n2. **分母是否正确？** 工程输出率只用 A+B；错误接受率只用 C–F。\n3. **哪类信号最可复核？** F1–F3 保留解剖点含义；F7–F9 对左右身份交换更稳健，适合节律而非精确接触。\n4. **C0–C6 哪个已验证？** 都没有独立验证；C6 仅是多信号研究候选。\n5. **R0–R5 是否等于足地？** 否，只是周期/节律估计。\n6. **方向未知能否输出？** 只有满足固定侧面直走证据的 M02 身份不变节律可继续；侧别/方向相关指标不行。\n7. **M03 为什么为空？** 缺少与首末事件对应的实测米数，像素距离不替代米。\n8. **M04/M05 是否解耦？** M04 可用无侧别连续真实事件；M05 必须全段侧别一致。\n9. **模型比较是否完整？** A/B 五个样本均有 Lite/Full/Heavy；补跑的远景 side-walk 三模型均保留 C 级结果。\n10. **能否进入临床/生产？** 不能。无按受试者隔离的训练/验证/测试集、无独立双评或同步参考、无儿童/脑瘫人群验证。\n\n## 方法选择\n\nP6 仅作为下一阶段候选：D4 指标化方向 + C6 多信号事件候选 + R5 身份不变节律 + 指标依赖矩阵。选择依据是工程可解释性、拒绝无证据输出和模块解耦，不是测试集准确率。所有阈值（100 ms 融合、12% 节律一致、方向线性等）是开发参数，未成为医学阈值。\n\n## 证据文件\n\n- [结果 JSON](STAGE_8_6_PHASE3_RESULTS.json) / [结果 CSV](STAGE_8_6_PHASE3_RESULTS.csv)\n- [基线修正](STAGE_8_6_PHASE3_BASELINE_CORRECTION.md)\n- [信号](STAGE_8_6_GAIT_SIGNAL_FEATURES.md) / [事件](STAGE_8_6_GAIT_EVENT_EXPERIMENT.md) / [节律](STAGE_8_6_RHYTHM_ESTIMATION.md)\n- [方向](STAGE_8_6_WALKING_SEGMENT_DIRECTION.md) / [依赖矩阵](STAGE_8_6_METRIC_DEPENDENCY_MATRIX.md)\n- 开发标注工具：\`scripts/stage86-gait-annotation-tool.html\`。\n\n## 论文边界\n\n[Hii 2023](https://doi.org/10.3390/s23146489) 使用了参考系统验证；[Kim 2022](https://doi.org/10.1371/journal.pone.0275878) 使用三维足标记点与按受试者划分；[Pantzar-Castilla 2024](https://doi.org/10.1186/s12891-024-07853-9) 使用标准化固定侧面采集。本项目公开成人短视频、单目 RGB 与单人开发标注不具备这些条件。\n`)

console.log(JSON.stringify({ videos: classificationRows.length, eligible: eligibleVideos.length, negative: classificationRows.length - eligibleVideos.length,
  controlledRuns: controlledRows.length, eventRuns: eventRows.length, rhythmRuns: rhythmRows.length, pipelineRuns: pipelineRows.length,
  modelRuns: modelRows.length, p6EligibleM02OutputRate: outputRate, p6NegativeFalseAcceptanceRate: falseAcceptance,
  independentAccuracy: 'BLOCKED' }, null, 2))

function median(values: number[]) { return values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)] }
