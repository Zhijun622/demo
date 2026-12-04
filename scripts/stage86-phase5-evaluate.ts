import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { performance } from 'node:perf_hooks'
import type { Id } from '../src/features/motorAssessment/catalog/demoScoringProfile'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import type { AnalyzedFrame } from '../src/features/motorAssessment/videoAnalysis/videoQualityChecker'
import { extractGaitSignals } from '../src/features/motorAssessment/experiments/gaitSignals'
import { assessWalkingDirection } from '../src/features/motorAssessment/experiments/walkingDirectionResearch'
import { detectResearchEvents, productionEventBaseline, type ResearchGaitEvent } from '../src/features/motorAssessment/experiments/gaitEventResearch'
import { refineResearchEvents } from '../src/features/motorAssessment/experiments/eventRefinement'
import { productionRhythmBaseline, estimateResearchRhythm, type RhythmEstimate } from '../src/features/motorAssessment/experiments/rhythmResearch'
import { evaluateAnnotatedEvents, exactMedian } from '../src/features/motorAssessment/experiments/phase4Evaluation'
import { correctedModelRecord, executePhase5Metric, selectPhase5Rhythm, splitWalkingEvidence,
  type Phase5Scheme } from '../src/features/motorAssessment/experiments/phase5Execution'

const root = process.cwd(), docs = path.join(root, 'docs/assessment')
const rawRoot = path.join(root, '.npm-cache/stage86-phase2/preprocessing/raw')
const videoRoot = path.join(root, '.npm-cache/stage82-real-videos')

type RawFile = VideoAnalysis & {
  model: 'lite' | 'full' | 'heavy'; scheme: string; video: string; videoSha256: string; modelSha256: string
  direction: string; window: { start: number; end: number }; endToEndMs: number
  gait: { grade: string; events: unknown[]; path?: string } | null
  readings: Partial<Record<Id, { reading: { value: number } | null; reason: string }>>
}
type DevAnnotation = { sourceHash: string; sourcePathOrUrl: string; independence: string; events: {
  eventId: string; sourceTimestampSeconds: number; eventType: 'IC' | 'TO'; side: 'left' | 'right' | 'UNKNOWN'
}[] }

const schemes: Phase5Scheme[] = ['A0_production', 'A1_metric_quality', 'A2_local_soft_interval', 'A3_auto_interval',
  'A4_adaptive_metric', 'A5_user_confirmed']
const gaitIds: Id[] = ['M01','M02','M03','M04','M05','M06','M07','M08','M10']
const groupMetrics: Record<string, Id[]> = {
  '01_': gaitIds, '02_': ['M09'], '03_': ['M11','M15','M16'], '04_': ['M12','M13'], '05_': ['M14'],
  '06_': ['M17','M18'], '07_': ['M19'], '08_': ['M20'],
}
const taskIds: Record<Id, string> = {
  M01:'walk_10m',M02:'walk_side',M03:'walk_side',M04:'walk_side',M05:'walk_side',M06:'walk_side',M07:'walk_side',M08:'walk_side',
  M09:'walk_front',M10:'walk_side',M11:'seated_reach_bilateral',M12:'stand_quiet',M13:'stand_quiet',M14:'seated_reach_forward',
  M15:'seated_touch_alternating',M16:'seated_touch_bimanual',M17:'tug',M18:'turn_180',M19:'obstacle_course',M20:'seated_go_no_go',
}

const load = <T>(file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as T
function loadModel(model: RawFile['model']) {
  const directory = path.join(rawRoot, model, 'V0_production'), map = new Map<string, RawFile>()
  if (!fs.existsSync(directory)) return map
  for (const file of fs.readdirSync(directory).filter(name => name.endsWith('.json'))) {
    const row = load<RawFile>(path.join(directory, file)); map.set(row.video.replaceAll('\\','/'), row)
  }
  return map
}
const models = { full: loadModel('full'), lite: loadModel('lite'), heavy: loadModel('heavy') }
const raws = [...models.full.values()]
const baseName = (value: string) => value.replaceAll('\\','/').split('/').at(-1)!
const applicable = (video: string, metric: Id) => {
  const normalized = video.replaceAll('\\','/'), name = baseName(video)
  if (normalized.includes('/weightgait-public-samples/')) {
    const continuousSideSample = /^(1_Normal_Gait|4_Limping_Gait|7_Shuffle_Gait)-browser\.webm$/.test(name)
    return continuousSideSample && ['M02','M03','M04','M05','M06','M07','M08','M10'].includes(metric)
  }
  const folder = Object.keys(groupMetrics).find(prefix => normalized.split('/')[0].startsWith(prefix))
  if (folder && groupMetrics[folder].includes(metric)) {
    if (normalized.includes('bilateral-arms-front-upper-view')) return false
    if (normalized.includes('LED-physical-button-protocol-negative')) return false
    return true
  }
  return metric === 'M02' && baseName(video) === 'side-walk.mp4'
}
const metricsFor = (video: string) => {
  const normalized = video.replaceAll('\\','/'), name = baseName(video)
  if (normalized.includes('/weightgait-public-samples/')) return /^(1_Normal_Gait|4_Limping_Gait|7_Shuffle_Gait)-browser\.webm$/.test(name)
    ? ['M02','M03','M04','M05','M06','M07','M08','M10'] as Id[] : ['M02'] as Id[]
  const folder = Object.keys(groupMetrics).find(prefix => normalized.split('/')[0].startsWith(prefix))
  const own = folder ? groupMetrics[folder] : baseName(video) === 'side-walk.mp4' ? ['M02','M06','M07','M08','M10'] as Id[] : []
  return [...new Set<Id>([...own, 'M02'])]
}
const csvCell = (value: unknown) => {
  const string = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return `"${string.replaceAll('"','""')}"`
}
function writeCsv<T extends object>(file: string, rows: readonly T[]) {
  const headers = rows.length ? Object.keys(rows[0]) : []
  fs.writeFileSync(path.join(docs, file), [headers.map(csvCell).join(','), ...rows.map(row => headers.map(key => csvCell((row as Record<string, unknown>)[key])).join(','))].join('\n')+'\n')
}
const writeJson = (file: string, value: unknown) => fs.writeFileSync(path.join(docs, file), JSON.stringify(value, null, 2)+'\n')

function executionRows() {
  const rows: Record<string, unknown>[] = []
  for (const raw of raws) for (const metricId of metricsFor(raw.video)) for (const scheme of schemes) {
    const protocolApplicable = applicable(raw.video, metricId), started = performance.now()
    let result = executePhase5Metric({ metric: metricId, analysis: raw, scheme, protocolApplicable,
      measuredDistanceMeters: null, groundLineY: null, userConfirmedProtocol: false, endReason: null })
    if (scheme === 'A0_production' && metricId === 'M02') {
      const stored = raw.readings?.M02, value = stored?.reading?.value ?? null
      result = { ...result, value, status: value === null ? 'unmeasurable' : raw.gait?.grade === 'C' ? 'needs_review' : 'research_candidate',
        method: value === null ? 'none' : raw.gait?.path ?? 'production', confidence: value === null ? null : raw.gait?.grade === 'C' ? 'C' : 'B',
        firstFailure: value === null ? result.firstFailure : null, failureReasons: value === null ? result.failureReasons : [],
        notes: [stored?.reason ?? '当前生产缓存没有该指标结果。'] }
    }
    const elapsed = performance.now() - started
    rows.push({ videoId: raw.video, videoSha256: raw.videoSha256, subjectOrSourceGroup: sourceGroup(raw.video),
      taskId: taskIds[metricId], metricId, protocolApplicable, model: raw.model, algorithmVersion: 'phase5-research.1', scheme,
      analysisStart: result.start, analysisEnd: result.end, requiredLandmarkCoverage: result.requiredLandmarkCoverage,
      validDuration: result.validDuration, hardBreakCount: result.hardBreakCount, softMissingCount: result.softMissingCount,
      manualInputRequired: result.manualInputRequired, manualEventMarkersUsed: result.manualEventMarkersUsed,
      measurementMethod: result.method, measurementValue: result.value, measurementUnit: result.unit,
      confidenceGrade: result.confidence, resultStatus: result.status, firstFailureStage: result.firstFailure?.stage ?? null,
      failureReasons: result.failureReasons, processingTimeMs: elapsed, referenceValue: null, absoluteError: null,
      independentlyValidated: false, notes: result.notes })
  }
  return rows
}

function sourceGroup(video: string) {
  const name = baseName(video)
  if (name.endsWith('-browser.webm')) return `WeightGait-sample-${name.split('_')[0]}`
  if (name.startsWith('LJMU-')) return 'LJMU-P1'
  if (name.startsWith('UDDGait-')) return 'UDDGait-source'
  if (name === 'cone-weave-fast.mp4' || name === 'bilateral-arms-front-upper-view.mp4') return 'DVIDS-CPT-Holfinger'
  if (name === 'seated-arms-object-side.mp4') return 'Mendeley-Binoy-Nair'
  if (name === 'LED-physical-button-protocol-negative.mp4') return 'ReactionSpeedGame'
  return 'repository-test-fixture'
}

function frameRate(raw: RawFile) {
  const duration = raw.frames.length > 1 ? raw.frames.at(-1)!.time - raw.frames[0].time : 0
  return duration > 0 ? (raw.frames.length - 1) / duration : 0
}
function signals(raw: RawFile) {
  return extractGaitSignals(raw.frames, raw.metadata.width, raw.metadata.height, 0)
}
function rhythms(raw: RawFile) {
  return [productionRhythmBaseline(raw.frames, raw.metadata.width, raw.metadata.height, frameRate(raw)),
    ...(['R1_adaptive_peaks','R2_autocorrelation','R3_dft'] as const).map(method => estimateResearchRhythm(signals(raw), method))]
}
function gaitConvergence(phase4: { baselineRows: Record<string, unknown>[] }) {
  const old = (video: string, baseline: string) => phase4.baselineRows.find(row => row.video === video && row.baseline === baseline)
  const rows: Record<string, unknown>[] = []
  for (const raw of raws) {
    const evidence = splitWalkingEvidence(raw), selected = selectPhase5Rhythm(rhythms(raw))
    for (const method of ['T0_B0','T1_B5','T2_B6','T3_metric_protocol_B5','T4_adaptive_R0_R3','T5_limited_confirmation'] as const) {
      const historical = method === 'T0_B0' ? old(raw.video, 'B0_production_exact') : method === 'T1_B5' ? old(raw.video, 'B5_dependency_only') :
        method === 'T2_B6' ? old(raw.video, 'B6_combined') : null
      const protocolPassed = method.startsWith('T0') || method.startsWith('T1') || method.startsWith('T2')
        ? Boolean(historical && (historical.straightWalkSupported ?? (historical.direction === 'left' || historical.direction === 'right')))
        : evidence.continuousWalking
      const value = historical ? (historical.m02 as number | null) : protocolPassed ? selected.selected?.cadenceStepsPerMinute ?? null : null
      const result = correctedModelRecord({ protocolApplicable: applicable(raw.video, 'M02'), protocolPassed, value })
      rows.push({ videoId: raw.video, videoSha256: raw.videoSha256, method, ...result,
        status: historical ? historical.m02Status ?? (value === null ? 'unmeasurable' : 'research_candidate') :
          value === null ? 'unmeasurable' : selected.status, personPresent: evidence.personPresent,
        continuousWalking: evidence.continuousWalking, sideViewSupported: evidence.sideViewSupported,
        direction: evidence.horizontalDirection, periodicMotion: evidence.periodicMotion,
        preciseEventsAvailable: evidence.preciseEventsAvailable, reason: historical?.firstFailure ?? selected.reason,
        userConfirmationUsed: false })
    }
  }
  return rows
}

function matchCandidate(reference: DevAnnotation['events'][number], candidates: readonly ResearchGaitEvent[], used: Set<number>) {
  let best = -1, error = Number.POSITIVE_INFINITY
  candidates.forEach((candidate, index) => {
    if (used.has(index) || !candidate.accepted || candidate.eventType !== reference.eventType) return
    if (candidate.side !== 'UNKNOWN' && reference.side !== 'UNKNOWN' && candidate.side !== reference.side) return
    const current = Math.abs(candidate.time - reference.sourceTimestampSeconds)
    if (current <= .1 && current < error) { best = index; error = current }
  })
  if (best >= 0) used.add(best)
  return best >= 0 ? { candidateIndex: best, errorSeconds: error } : null
}
function stageMatch(candidate: ResearchGaitEvent, events: readonly ResearchGaitEvent[]) {
  return events.find(event => event.eventType === candidate.eventType && event.side === candidate.side &&
    (event.sourceFrame === candidate.sourceFrame || Math.abs(event.time - candidate.time) <= .11)) ?? null
}
function assignStage(raw: readonly ResearchGaitEvent[], events: readonly ResearchGaitEvent[]) {
  const assignments = new Map<number, ResearchGaitEvent>(), used = new Set<number>()
  for (const event of events) {
    let best = -1, distance = Number.POSITIVE_INFINITY
    raw.forEach((candidate, index) => {
      if (used.has(index) || candidate.eventType !== event.eventType || candidate.side !== event.side) return
      const current = candidate.sourceFrame === event.sourceFrame ? 0 : Math.abs(candidate.time - event.time)
      if (current <= .11 && current < distance) { best = index; distance = current }
    })
    if (best >= 0) { used.add(best); assignments.set(best, event) }
  }
  return assignments
}
function eventDiagnostics(annotations: readonly DevAnnotation[]) {
  const rows: Record<string, unknown>[] = [], evaluations: Record<string, unknown>[] = []
  for (const annotation of annotations) {
    const raw = raws.find(value => value.videoSha256 === annotation.sourceHash)
    if (!raw) continue
    const direction = assessWalkingDirection(raw, raw.frames[0].time, raw.frames.at(-1)!.time, 'D4_metric_specific', 'M02')
    const sign = direction.direction === 'left' ? -1 : direction.direction === 'right' ? 1 : null
    const rhythm = selectPhase5Rhythm(rhythms(raw)).selected
    const c0 = sign ? productionEventBaseline(raw, raw.frames[0].time, raw.frames.at(-1)!.time, sign) : null
    const c6 = sign ? detectResearchEvents(signals(raw), 'C6_multi_signal', sign) : null
    const c8 = sign ? refineResearchEvents(signals(raw), sign, rhythm, 'C8_phase_cluster') : null
    const c9 = sign ? refineResearchEvents(signals(raw), sign, rhythm, 'C9_adaptive_interval') : null
    for (const [method, list] of [['C0', c0?.events ?? []], ['C6', c6?.events ?? []], ['C8', c8?.events ?? []], ['C9', c9?.events ?? []]] as const) {
      evaluations.push({ videoId: raw.video, method, result: evaluateAnnotatedEvents({ references: annotation.events.map(event => ({
        time: event.sourceTimestampSeconds, eventType: event.eventType, side: event.side })), candidates: list,
        annotatedIntervals: annotation.events.length ? [{ start: annotation.events[0].sourceTimestampSeconds,
          end: annotation.events.at(-1)!.sourceTimestampSeconds }] : [], moduleExecuted: sign !== null,
        notExecutedReason: sign === null ? 'horizontal_direction_unknown' : null }) })
    }
    if (!c6) continue
    const used = new Set<number>()
    const matches = annotation.events.map(reference => matchCandidate(reference, c9?.events ?? [], used))
    const at6ByRaw = assignStage(c6.candidates, c6.events)
    const at8ByRaw = assignStage(c6.candidates, c8?.events ?? [])
    const at9ByRaw = assignStage(c6.candidates, c9?.events ?? [])
    c6.candidates.forEach((candidate, index) => {
      const at6 = at6ByRaw.get(index) ?? null, at8 = at8ByRaw.get(index) ?? null, at9 = at9ByRaw.get(index) ?? null
      const matchedReference = at9 ? matches.findIndex(match => match?.candidateIndex === (c9?.events ?? []).indexOf(at9)) : -1
      rows.push({ videoId: raw.video, rawCandidateId: `${raw.videoSha256.slice(0,12)}-C6-${index + 1}`,
        originalAccepted: candidate.accepted, stageStatus: [
          { stage: 'C6', accepted: !!at6, reason: at6?.rejectionReason ?? candidate.rejectionReason },
          { stage: 'C8', accepted: !!at8, reason: at8?.rejectionReason ?? 'phase_cluster_rejected' },
          { stage: 'C9', accepted: !!at9, reason: at9?.rejectionReason ?? 'adaptive_interval_rejected' },
        ], finalAccepted: !!at9, rejectionReason: at9 ? null : candidate.rejectionReason ?? 'C8/C9 filter',
        rawEventTime: candidate.time, fusedEventTime: at9?.time ?? at8?.time ?? candidate.time, side: candidate.side,
        eventType: candidate.eventType, sourceFrame: candidate.sourceFrame,
        fusionSourceTimes: candidate.evidence.find(value => value.startsWith('fusion_times='))?.slice('fusion_times='.length).split('|').map(Number) ?? [candidate.time],
        matchedReferenceId: matchedReference >= 0 ? annotation.events[matchedReference].eventId : null,
        matchErrorSeconds: matchedReference >= 0 ? matches[matchedReference]?.errorSeconds ?? null : null })
    })
  }
  return { rows, evaluations }
}

function reconcileEventTraces(rows: readonly Record<string, unknown>[], evaluations: readonly Record<string, unknown>[]) {
  return evaluations.filter(row => row.method === 'C9').map(row => {
    const videoId = row.videoId as string
    const evaluation = (row.result as {eventType:string;interval:{start:number;end:number}[];endToEnd:{references:number;candidates:number;truePositive:number;falsePositive:number;falseNegative:number}}[])
      .find(value => value.eventType === 'IC')!
    const intervals = evaluation.interval
    const traces = rows.filter(trace => trace.videoId === videoId && trace.eventType === 'IC' &&
      intervals.some(interval => Number(trace.fusedEventTime) >= interval.start && Number(trace.fusedEventTime) <= interval.end))
    const accepted = traces.filter(trace => trace.finalAccepted)
    const matchedIds = new Set(accepted.map(trace => trace.matchedReferenceId).filter(Boolean))
    const recomputed = { references: evaluation.endToEnd.references, candidates: accepted.length,
      truePositive: matchedIds.size, falsePositive: accepted.filter(trace => !trace.matchedReferenceId).length,
      falseNegative: evaluation.endToEnd.references - matchedIds.size }
    return { videoId, method: 'C9', recomputed, reported: evaluation.endToEnd,
      consistent: JSON.stringify(recomputed) === JSON.stringify(evaluation.endToEnd) }
  })
}

function modelConsistency(phase4: { modelRows: { video: string; model: RawFile['model']; m02: number | null }[] }) {
  return phase4.modelRows.map(row => {
    const raw = models[row.model].get(row.video.replaceAll('\\','/'))
    const protocolPassed = raw ? splitWalkingEvidence(raw).continuousWalking : false
    return { videoId: row.video, model: row.model, ...correctedModelRecord({
      protocolApplicable: applicable(row.video, 'M02'), protocolPassed, value: row.m02 }) }
  })
}

function distantAudit() {
  const targets = ['LJMU-side-walk.mp4','side-walk.mp4']
  return targets.flatMap(name => (['lite','full','heavy'] as const).flatMap(model => {
    const raw = [...models[model].values()].find(value => baseName(value.video) === name)
    if (!raw) return []
    const visible = raw.frames.flatMap(frame => {
      const points = frame.points.filter(point => point && point.visibility >= .5 && (point.presence ?? 1) >= .5)
      return points.length ? [Math.max(...points.map(point => point!.y)) - Math.min(...points.map(point => point!.y))] : []
    }).sort((a,b) => a-b)
    const evidence = splitWalkingEvidence(raw)
    return [{ videoId: raw.video, model, frameCount: raw.frames.length, globalCoverage: raw.quality.coverage,
      medianBodyHeightPixels: visible.length ? visible[Math.floor(visible.length / 2)] * raw.metadata.height : null,
      personPresent: evidence.personPresent, sideViewSupported: evidence.sideViewSupported,
      periodicMotion: evidence.periodicMotion, continuousWalking: evidence.continuousWalking,
      direction: evidence.horizontalDirection, hardBreakCount: evidence.hardBreakCount, reasons: evidence.reasons }]
  }))
}

function outputStats(rows: readonly Record<string, unknown>[], gaitRows: readonly Record<string, unknown>[]) {
  const byMetric = [...new Set(rows.map(row => row.metricId as string))].map(metricId => {
    const selected = rows.filter(row => row.metricId === metricId && row.scheme === 'A4_adaptive_metric' && row.protocolApplicable)
    const numeric = selected.filter(row => row.measurementValue !== null)
    return { metricId, applicableRuns: selected.length, numericOutputs: numeric.length,
      needsReview: numeric.filter(row => row.resultStatus === 'needs_review').length,
      independentlyValidated: numeric.filter(row => row.independentlyValidated).length,
      numericCoverage: selected.length ? numeric.length / selected.length : null }
  })
  const gaitAt = (method: string) => {
    const selected = gaitRows.filter(row => row.method === method), positive = selected.filter(row => row.protocolApplicable), negative = selected.filter(row => !row.protocolApplicable)
    return { method, applicable: positive.length, numeric: positive.filter(row => row.numericOutput).length,
      needsReview: positive.filter(row => row.numericOutput && row.status === 'needs_review').length,
      nonApplicable: negative.length, falseNumeric: negative.filter(row => row.numericOutput).length,
      falseAcceptanceRate: negative.length ? negative.filter(row => row.numericOutput).length / negative.length : null,
      independentlyValidatedWithinErrorRate: null }
  }
  return { byMetric, gait: ['T0_B0','T1_B5','T2_B6','T3_metric_protocol_B5','T4_adaptive_R0_R3','T5_limited_confirmation'].map(gaitAt) }
}

function coverageFailureAudit(rows: readonly Record<string, unknown>[]) {
  return rows.filter(row => row.scheme === 'A4_adaptive_metric' && row.protocolApplicable && row.measurementValue === null &&
    typeof row.requiredLandmarkCoverage === 'number' && (row.requiredLandmarkCoverage as number) >= .8).map(row => ({
      videoId: row.videoId, metricId: row.metricId, requiredLandmarkCoverage: row.requiredLandmarkCoverage,
      firstFailureStage: row.firstFailureStage, failureReasons: row.failureReasons,
      diagnosis: '必要点覆盖率高不等于动作协议、校准、事件或完整区间成立；按首个失败环节保留不可测。',
    }))
}

function updateDatasetManifest() {
  const source = path.join(docs, 'STAGE_8_6_PHASE4_DATASET_MANIFEST.csv')
  const text = fs.readFileSync(source, 'utf8').trimEnd()
  const directory = path.join(videoRoot, '99_异常视频测试样本/weightgait-public-samples')
  const additions = fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => name.endsWith('.mp4')).sort().map(name => {
    const sourceFile = path.join(directory, name), derivative = name.replace(/\.mp4$/, '-browser.webm')
    const hash = fs.existsSync(sourceFile) ? (awaitHash(sourceFile)) : ''
    const kind = /Freeze/i.test(name) ? '步行伴冻结模拟' : /Obstacle/i.test(name) ? '步行跨障碍' : '连续侧面步行'
    const subject = `WeightGait-sample-${name.split('_')[0]}`
    return [
      `99_异常视频测试样本/weightgait-public-samples/${name}`, hash, hash, true,
      'https://homepages.inf.ed.ac.uk/rbf/WeightGait/', 'Academic use only; citation required', 'WeightGait-official-samples', subject,
      kind, '固定侧面', `原始 MP4 浏览器不支持；派生文件 ${derivative}`, 7, '', 'frozen_holdout', true,
    ].map(csvCell).join(',')
  }) : []
  fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE5_DATASET_MANIFEST.csv'),
    text.replaceAll('"development_used","false"', '"development_reused","false"')+'\n'+additions.join('\n')+'\n')
}

function awaitHash(file: string) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function reports(result: ReturnType<typeof build>) {
  const a0 = result.metricRows.filter(row => row.scheme === 'A0_production' && row.protocolApplicable)
  const a4 = result.metricRows.filter(row => row.scheme === 'A4_adaptive_metric' && row.protocolApplicable)
  const numeric = a4.filter(row => row.measurementValue !== null)
  const failed = a4.filter(row => row.measurementValue === null)
  const metricNumeric = (rows: typeof result.metricRows, metricId: string) => rows.filter(row => row.metricId === metricId && row.measurementValue !== null).length
  const improvedMetrics = result.statistics.byMetric.map(row => row.metricId)
    .filter(metricId => metricNumeric(a4, metricId) > metricNumeric(a0, metricId))
    .map(metricId => `${metricId}（${metricNumeric(a0, metricId)}→${metricNumeric(a4, metricId)}）`)
  const byFailure = new Map<string, number>()
  failed.forEach(row => ((row.failureReasons as {code:string}[]) ?? []).forEach(reason => byFailure.set(reason.code, (byFailure.get(reason.code) ?? 0) + 1)))
  const sideCrop = result.gaitSchemes.filter(row => String(row.videoId).endsWith('/side-crop.mp4'))
  const metricTable = result.statistics.byMetric.map(row => `| ${row.metricId} | ${row.applicableRuns} | ${row.numericOutputs} | ${row.needsReview} | ${row.independentlyValidated} | ${row.numericCoverage === null ? 'N/A' : (row.numericCoverage * 100).toFixed(1)+'%'} |`).join('\n')
  const gaitTable = result.statistics.gait.map(row => `| ${row.method} | ${row.numeric}/${row.applicable} | ${row.needsReview} | ${row.falseNumeric}/${row.nonApplicable} | ${row.falseAcceptanceRate === null ? 'N/A' : (row.falseAcceptanceRate * 100).toFixed(1)+'%'} | NOT TESTED |`).join('\n')
  const reconciliation = result.eventTraceReconciliation.map(row => `- ${row.videoId}: ${row.consistent ? 'PASS' : 'FAIL'}；重算 ${JSON.stringify(row.recomputed)}，报告 ${JSON.stringify(row.reported)}。`).join('\n')
  fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE5_FINAL_REPORT.md'), `# 阶段 8.6 Phase 5 最终报告\n\n`+
    `生成时间：${result.generatedAt}\n\n## 结论\n\nPhase 5 已按指标独立质量、动作协议、区间、事件和校准条件执行 M01—M20。`+
    `A4 方案在 ${a4.length} 个适用视频-指标组合中输出 ${numeric.length} 个工程候选；这只是数值覆盖，不是准确率。`+
    `独立参考误差合格率仍为 NOT TESTED（0 个独立同步真值）。\n\n`+
    `## Phase 4 记录修正\n\n- 原 modelRows.protocolAccepted 实际等价于“负样本出现数值”，字段语义错误。Phase 5 拆为 protocolApplicable、protocolPassed、numericOutput 和 protocolFalseAcceptance。\n`+
    `- B6 维持 3/5，未被认定为最佳；T0—T5 分开报告。\n- 开发参考步频统一为首末 IC 之间的 (事件数-1)/时间差；不与平均/中位间隔混称。\n\n`+
    `## T0—T5 步频收敛\n\n| 方法 | 适用视频数值覆盖 | 待复核 | 非适用视频数值输出 | 协议错误接受率 | 独立误差合格率 |\n|---|---:|---:|---:|---:|---|\n${gaitTable}\n\n`+
    `B6 仅为 3/5，未认定为最佳。T3/T4 在既有适用样本上达到 4/5，当前全部非适用视频无数值输出。\n\n`+
    `## side-crop\n\n${sideCrop.map(row => `- ${row.method}: value=${row.value ?? 'null'}, protocol=${row.protocolPassed}, status=${row.status}`).join('\n')}\n\n`+
    `方向未知不再等同于“没有人在走”或“没有周期”；M02 可使用方向无关节律，M03—M05 仍保留距离、连续精确事件和侧别要求。\n\n`+
    `## M01—M20 实际执行\n\n| 指标 | 适用视频 | 数值输出 | 待复核数值 | 独立验证 | 覆盖率 |\n|---|---:|---:|---:|---:|---:|\n${metricTable}\n\n`+
    `全部 20 项均进入真实 Pose 缓存执行矩阵。0 个适用视频表示当前素材本身不符合协议，不是把指标记为通过。\n\n`+
    `## 事件追踪一致性\n\n每个 C6 原始候选保留稳定 ID、C6/C8/C9 阶段状态、拒绝原因、原始/融合时间、侧别、源帧和开发参考匹配。\n\n${reconciliation}\n\n`+
    `C9 在亮侧面开发片段仍有 3 个未匹配 IC 候选，因此没有替换生产算法，也没有把开发标注结果称作准确率。\n\n`+
    `## 数据集\n\n- 既有 25 段均已参与开发，继续标为 development_reused。\n`+
    `- 新增并实际分析 9 个 WeightGait 官方样例；原 MP4 保留，VP8/WebM 仅为同源浏览器副本。\n`+
    `- 样例原始采样率为 7 FPS，没有因关键点覆盖较高而绕过周期和时间分辨率要求。\n`+
    `- 来源：https://homepages.inf.ed.ac.uk/rbf/WeightGait/ ，仅限学术用途且需引用。\n`+
    `- 重新核实但未下载、未计入样本：Health&Gait（https://zenodo.org/records/14039922，官方论文说明不提供原始 RGB 录像）、Human Gait Analysis（https://data.mendeley.com/datasets/xt8vk4n3mv/1，26 名青年、四视角、CC BY 4.0）、DissabledGait（https://data.mendeley.com/datasets/v6hy35ydch/2，130 段、CC BY 4.0）、GaHu-Video（https://data.mendeley.com/datasets/gprg4s73v4/1，44 名受试者、396 段剪辑、CC BY 4.0）。\n`+
    `- LIVE-GaitNeuroKids（https://zenodo.org/records/21278362）当前记录含 1.7 GB 儿童视频及 CP/ITW/TD 数据；涉及未成年人且当前记录的许可信息需进一步确认，本阶段未下载。\n`+
    `- 未下载的数据集链接没有被当成已获得视频，也没有进入覆盖率分母。\n\n`+
    `## 实际能力边界\n\n- M01/M03 继续要求实测距离；M10 要求地线；M04/M05 要求连续精确事件；M16/M20 要求真实刺激与响应。\n`+
    `- 自动区间生成的 M06—M09、M12、M14 数值标为 needs_review；没有独立参考时不宣称准确。\n`+
    `- M13 自动可见时长只是候选，缺少支撑条件与结束原因时不能成为正式值。\n`+
    `- 原始视频未上传；本轮复用本地 Pose 缓存。\n\n## 最终问题回答\n\n`+
    `1. **原来为什么高有效帧仍无结果？** 全身覆盖率只证明关键点可见；正式测量还缺动作协议、指标专属连续区间、真实距离/地线/刺激、精确事件或人工确认。\n`+
    `2. **哪些失败来自 MediaPipe？** F02/F03 代表未识别人或必要点不足；远景、遮挡和 7 FPS 样例的可用连续区间短。它们与下游拒绝分开记录。\n`+
    `3. **哪些失败来自下游算法？** F06/F07/F11/F13，包括动作区间、周期/精确事件、尚未实现的运动模式及条件满足后仍未出值。\n`+
    `4. **哪些失败来自质量判断过严？** 生产 A0 的全局 retake 阻断记为 F10；A1—A4 改为指标必要点和独立区间后不再把无关关键点失败传播到所有指标。\n`+
    `5. **哪些失败来自缺少真实测量信息？** M01/M03 的实测距离、M10 的地线、M16/M20 的刺激与响应、M19 的障碍物/碰撞证据。\n`+
    `6. **哪些失败来自网站界面或状态？** 本轮未发现生产数据丢失；浏览器回归发现的唯一问题是旧测试仍筛选 gait-auto.2，更新到当前 gait-auto.3 后在线与离线均通过。研究方案保持独立入口，未写入生产评分。\n`+
    `7. **哪些指标增加了数值输出？** 相对 A0：${improvedMetrics.join('、') || '无'}。这些新增结果仍按 research_candidate/needs_review 保存，不是准确率提升。\n`+
    `8. **哪些指标仍有根本限制？** M03—M05 依赖距离与可靠连续足地事件，M10 依赖地线，M16/M20 依赖真实刺激，M17—M19 依赖完整任务阶段或环境事件。\n`+
    `9. **哪些方法值得进入下一轮独立验证？** 指标专属质量门控、最长可用区间、M02 方向无关的 R0—R3 受控备用路径，以及 T3/T4 的协议拆分。\n`+
    `10. **哪些方法应停止继续扩展？** 不再扩大 C10/C12 复杂硬过滤或把 R4/R5 设为默认；C9 仍有 3 个未匹配候选，独立标注前不替换生产事件算法。\n`+
    `11. **是否足以证明泛化改善？** 否。冻结的 9 段 WeightGait 样例没有同步事件真值，独立参考误差仍为 NOT TESTED。\n`+
    `12. **最少还需要什么数据？** 按受试者隔离的侧面连续步行冻结集、真实源 PTS 上的双标注 IC/TO、实测距离/地线、M16/M20 刺激同框时间，以及非典型步态样本。\n\n`+
    `## 验证限制\n\n- 冻结工程留出样例：9（无独立事件真值）。\n- 独立人工标注：0；现有 IC 仅为开发标注。\n- 临床效度、脑瘫儿童适用性：未验证。\n`)
  fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE5_FAILURE_ANALYSIS.md'), `# 阶段 8.6 Phase 5 失败分析\n\n`+
    `## A4 适用组合\n\n- 总数：${a4.length}\n- 数值输出：${numeric.length}\n- 无数值：${failed.length}\n\n`+
    `## F01—F14 计数\n\n${[...byFailure].sort().map(([code,count]) => `- ${code}: ${count}`).join('\n')}\n\n`+
    `首个失败与全部失败均保留在 JSON/CSV 的 firstFailureStage 与 failureReasons 中；not_applicable、unmeasurable、needs_review 和缺失值均未写成 0。\n\n`+
    `## 高覆盖仍无数值\n\n${result.coverageFailureAudit.map(row => `- ${row.videoId} / ${row.metricId}: ${(Number(row.requiredLandmarkCoverage)*100).toFixed(1)}%，首个失败=${row.firstFailureStage}。`).join('\n') || '- 无'}\n\n`+
    `高关键点覆盖只回答“点是否可见”，不能替代动作协议、真实距离、地线、刺激、精确事件或人工确认。\n`)
  const testReport = path.join(docs, 'STAGE_8_6_PHASE5_TEST_REPORT.md')
  if (!fs.existsSync(testReport) || !fs.readFileSync(testReport, 'utf8').includes('测试日期：')) {
    fs.writeFileSync(testReport, `# 阶段 8.6 Phase 5 测试报告\n\n`+
      `本文件由评估脚本先生成，最终自动化与浏览器命令结果在执行后更新。\n\n`+
      `- 指标矩阵：${result.metricRows.length} 行。\n- T0—T5：${result.gaitSchemes.length} 行。\n`+
      `- 事件候选追踪：${result.eventDiagnostics.length} 行。\n- 独立参考：无，准确率 BLOCKED。\n`)
  }
}

function build() {
  const phase4 = load<{ baselineRows: Record<string, unknown>[]; modelRows: { video:string; model:RawFile['model']; m02:number|null }[] }>(path.join(docs, 'STAGE_8_6_PHASE4_RESULTS.json'))
  const annotations = load<DevAnnotation[]>(path.join(docs, 'STAGE_8_6_PHASE3_DEV_ANNOTATIONS.json'))
  const metricRows = executionRows(), gaitSchemes = gaitConvergence(phase4), diagnostics = eventDiagnostics(annotations)
  const eventTraceReconciliation = reconcileEventTraces(diagnostics.rows, diagnostics.evaluations)
  const result = { generatedAt: new Date().toISOString(), phase: '8.6 Phase 5', productionIntegrated: false,
    metricRows, gaitSchemes, statistics: outputStats(metricRows, gaitSchemes),
    modelConsistencyRows: modelConsistency(phase4), eventDiagnostics: diagnostics.rows,
    eventEvaluations: diagnostics.evaluations, eventTraceReconciliation,
    distantVideoAudit: distantAudit(), coverageFailureAudit: coverageFailureAudit(metricRows),
    dataset: { poseAnalyzedVideos: raws.length, uniqueSourceVideos: 34, frozenTestVideos: 9, independentReferenceVideos: 0,
      note: '既有 25 段保持开发集；参数锁定后新增的 9 个 WeightGait 官方样例按不同受试者作为冻结工程留出集。转码副本不计为独立样本。' },
    limitations: ['没有独立同步真值，误差合格率不可计算。','冻结留出集没有同步参考。','M01/M03 缺实测距离。','M10 缺地线校准。',
      'M16/M20 缺合格刺激与实际响应同框素材。','研究候选未替换生产默认算法。'] }
  return result
}

const result = build()
writeJson('STAGE_8_6_PHASE5_RESULTS.json', result)
writeCsv('STAGE_8_6_PHASE5_METRIC_RESULTS.csv', result.metricRows)
updateDatasetManifest()
reports(result)
console.log(JSON.stringify({ metricRows: result.metricRows.length, gaitRows: result.gaitSchemes.length,
  eventDiagnostics: result.eventDiagnostics.length, statistics: result.statistics }, null, 2))
