import fs from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { frameIssues, jointVisible, qualityOf, type AnalysisSetup, type AnalyzedFrame } from '../src/features/motorAssessment/videoAnalysis/videoQualityChecker'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import { identityIssue } from '../src/features/motorAssessment/catalog/footIdentity'
import { requiredPoints } from '../src/features/motorAssessment/catalog/metricPoints'
import type { Id } from '../src/features/motorAssessment/catalog/demoScoringProfile'
import { walkingDirection, recommendWindow } from '../src/features/motorAssessment/catalog/walkingTracks'
import { detectContacts, readGait, type GaitEvidence } from '../src/features/motorAssessment/catalog/gaitDetection'
import { processKeypoints, type RepairMethod } from '../src/features/motorAssessment/experiments/keypointProcessing'
import { trackIdentity, type IdentityScheme } from '../src/features/motorAssessment/experiments/identityTracking'
import { metricSegments, recoverGaitMetric, type RecoveryScheme } from '../src/features/motorAssessment/experiments/segmentRecovery'

const root = process.cwd()
const rawRoot = path.join(root, '.npm-cache/stage86-phase2/preprocessing/raw')
const outputRoot = path.join(root, '.npm-cache/stage86-phase2')
const docs = path.join(root, 'docs/assessment')
const figures = path.join(root, 'docs/figures')
fs.mkdirSync(outputRoot, { recursive: true }); fs.mkdirSync(figures, { recursive: true })
const setup: AnalysisSetup = { task: 'stand_quiet', metric: 'M02', nearSide: 'left', hand: 'right', lightPoint: null, buttonPoint: null }
const metrics = Array.from({ length: 20 }, (_, index) => `M${String(index + 1).padStart(2, '0')}` as Id)

type RawFile = {
  model: string; scheme: string; video: string; videoSha256: string; modelSha256: string; delegate: 'GPU' | 'CPU'
  metadata: VideoAnalysis['metadata']; quality: VideoAnalysis['quality']; frames: AnalyzedFrame[]; gait: GaitEvidence | null
  readings: Record<string, { reading: { value: number } | null; reason: string; steps: number }>; direction: string; window: { start: number; end: number }
  initMs: number; endToEndMs: number; raw: { inferenceMs: number }[]; cleanup: Record<string, boolean>
}

const load = <T>(file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as T
const listJson = (directory: string) => fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => name.endsWith('.json')).map(name => path.join(directory, name)) : []
const category = (video: string) => /oblique|front(?:-walk|\.mp4)|standing|squat|lunge|jacks|arms|seated|TUG|cone|LED/i.test(video) ? 'wrong_task_or_view' :
  /side-walk\.mp4$|side-crop|occlusion|exit-or-distance/i.test(video) ? 'stress' : 'standard'

function durationAt(frames: readonly AnalyzedFrame[], index: number) {
  const next = frames[index + 1]
  const delta = next ? next.time - frames[index].time : frames[index].duration ?? 0
  return Number.isFinite(delta) && delta > 0 && delta <= .2 ? delta : 0
}

function chainUsable(frame: AnalyzedFrame, side: 0 | 1) {
  return [23, 25, 27, 29, 31].every(index => jointVisible(frame.points[index + side]))
}

function diagnostics(raw: RawFile) {
  const counters = { detected: 0, finite: 0, lowVisibility: 0, lowPresence: 0, outOfRange: 0, totalPoints: 0,
    leftChainFrames: 0, rightChainFrames: 0, bothChainFrames: 0, eitherChainFrames: 0,
    leftChainSeconds: 0, rightChainSeconds: 0, bothChainSeconds: 0, eitherChainSeconds: 0 }
  const identity = { suspect: 0, insufficient: 0, interrupted: 0, boundary: 0, none: 0,
    suspectSeconds: 0, insufficientSeconds: 0, interruptedSeconds: 0, boundarySeconds: 0 }
  const availability = Object.fromEntries(metrics.map(metric => [metric, { frames: 0, seconds: 0 }])) as Record<Id, { frames: number; seconds: number }>
  raw.frames.forEach((frame, index) => {
    const dt = durationAt(raw.frames, index)
    if (frame.points.length) counters.detected++
    for (let pointIndex = 0; pointIndex < 33; pointIndex++) {
      counters.totalPoints++
      const point = frame.points[pointIndex]
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.visibility) || !Number.isFinite(point.presence ?? 1)) continue
      counters.finite++
      if (point.visibility < .5) counters.lowVisibility++
      if ((point.presence ?? 1) < .5) counters.lowPresence++
      if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) counters.outOfRange++
    }
    const left = chainUsable(frame, 0), right = chainUsable(frame, 1)
    if (left) { counters.leftChainFrames++; counters.leftChainSeconds += dt }
    if (right) { counters.rightChainFrames++; counters.rightChainSeconds += dt }
    if (left && right) { counters.bothChainFrames++; counters.bothChainSeconds += dt }
    if (left || right) { counters.eitherChainFrames++; counters.eitherChainSeconds += dt }
    for (const metric of metrics) {
      if (requiredPoints(metric, true).every(point => jointVisible(frame.points[point]))) { availability[metric].frames++; availability[metric].seconds += dt }
    }
    const issue = identityIssue(raw as unknown as VideoAnalysis, index, 'left') || identityIssue(raw as unknown as VideoAnalysis, index, 'right')
    const kind = /交换|跳变/.test(issue) ? 'suspect' : /缺点|太小/.test(issue) ? 'insufficient' : /中断/.test(issue) ? 'interrupted' : /边界/.test(issue) ? 'boundary' : 'none'
    identity[kind]++
    if (kind !== 'none') identity[`${kind}Seconds` as keyof typeof identity] += dt
  })
  const span = raw.frames.length > 1 ? raw.frames.at(-1)!.time - raw.frames[0].time : 0
  return { model: raw.model, scheme: raw.scheme, video: raw.video, group: category(raw.video), spanSeconds: span,
    counters, availability, identity, production: { quality: raw.quality, direction: raw.direction, window: raw.window,
      gaitGrade: raw.gait?.grade ?? null, gaitReason: raw.gait?.reason ?? null, readings: raw.readings },
    reproducibility: { videoSha256: raw.videoSha256, modelSha256: raw.modelSha256, delegate: raw.delegate,
      initMs: raw.initMs, coldInferenceMs: raw.raw[0]?.inferenceMs ?? null,
      warmMeanInferenceMs: raw.raw.length > 1 ? raw.raw.slice(1).reduce((sum, item) => sum + item.inferenceMs, 0) / (raw.raw.length - 1) : null,
      endToEndMs: raw.endToEndMs, cleanup: raw.cleanup } }
}

function rebuild(raw: RawFile, points: readonly (readonly (AnalyzedFrame['points'][number])[])[], uncertain = new Set<number>()): VideoAnalysis {
  const frames = raw.frames.map((frame, index) => {
    const usablePoints = uncertain.has(index) ? points[index].map((point, joint) => joint >= 23 ? null : point) : points[index]
    return { ...frame, points: usablePoints, issues: frameIssues(usablePoints, usablePoints.length ? 1 : 0, setup, raw.metadata.width / raw.metadata.height) }
  })
  return { metadata: raw.metadata, frames, delegate: raw.delegate,
    quality: qualityOf(raw.metadata, setup.task, frames, raw.quality.rejectedTimestamps, true) }
}

const eSchemes: { id: string; model: 'lite' | 'full'; k: RepairMethod; gap: number; cutoff: number; order: 2 | 4; identity: IdentityScheme; segment: RecoveryScheme }[] = [
  { id: 'E0', model: 'lite', k: 'K0_raw', gap: .1, cutoff: 5, order: 2, identity: 'I0_local', segment: 'G0_global' },
  { id: 'E1', model: 'full', k: 'K0_raw', gap: .1, cutoff: 5, order: 2, identity: 'I0_local', segment: 'G0_global' },
  { id: 'E2', model: 'full', k: 'K1_flag', gap: .1, cutoff: 5, order: 2, identity: 'I0_local', segment: 'G0_global' },
  { id: 'E3', model: 'full', k: 'K2_linear', gap: .1, cutoff: 5, order: 2, identity: 'I0_local', segment: 'G0_global' },
  { id: 'E4', model: 'full', k: 'K5_linear_butterworth', gap: .1, cutoff: 5, order: 2, identity: 'I0_local', segment: 'G0_global' },
  { id: 'E5', model: 'full', k: 'K5_linear_butterworth', gap: .1, cutoff: 5, order: 2, identity: 'I1_multiframe', segment: 'G1_longest' },
  { id: 'E6', model: 'full', k: 'K5_linear_butterworth', gap: .1, cutoff: 5, order: 2, identity: 'I2_bidirectional', segment: 'G2_metric_specific' },
  { id: 'E7', model: 'full', k: 'K5_linear_butterworth', gap: .1, cutoff: 5, order: 2, identity: 'I3_global_dp', segment: 'G3_metric_specific_review' },
]

function phase84Lite() {
  const base = path.join(root, '.npm-cache/stage84-diagnostics/after')
  const manifest = load<Record<string, string>>(path.join(base, 'paths.json'))
  const output = new Map<string, RawFile>()
  const seen = new Set<string>()
  for (const [video, digest] of Object.entries(manifest)) {
    if (!video.includes('/') || seen.has(digest)) continue
    seen.add(digest)
    const summary = load<Record<string, unknown>>(path.join(base, `${digest}.json`))
    const framesPath = path.join(base, `${digest}.frames.gz`)
    if (summary.error || !fs.existsSync(framesPath)) continue
    const frames = JSON.parse(gunzipSync(fs.readFileSync(framesPath)).toString()) as AnalyzedFrame[]
    output.set(video.replaceAll('\\', '/'), { ...summary, model: 'lite', scheme: 'V0_production', video, videoSha256: digest,
      modelSha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a', frames, raw: [], cleanup: {},
      readings: (summary.results ?? {}) as RawFile['readings'] } as unknown as RawFile)
  }
  return output
}

const fullFiles = listJson(path.join(rawRoot, 'full/V0_production'))
const full = new Map(fullFiles.map(file => { const raw = load<RawFile>(file); return [raw.video, raw] }))
const lite = phase84Lite()

function classifyFailure(direction: string, evidence: GaitEvidence | null, reading: { value: number } | null, uncertain: number, segments: number) {
  if (direction !== 'left' && direction !== 'right') return { module: 'protocol', category: 'direction_or_view' }
  if (uncertain) return { module: 'identity', category: 'uncertain_identity' }
  if (!segments) return { module: 'segment', category: 'no_contiguous_metric_segment' }
  if (!evidence || evidence.grade === 'C') return { module: 'event_detection', category: 'insufficient_contact_sequence' }
  if (!reading) return { module: 'measurement', category: 'metric_input_or_sequence_missing' }
  return { module: 'none', category: 'output_available' }
}

const rows: Record<string, unknown>[] = []
const detailed: Record<string, unknown>[] = []
for (const scheme of eSchemes) {
  const source = scheme.model === 'full' ? full : lite
  for (const [video, raw] of source) {
    const processed = processKeypoints(raw.frames.map(frame => ({ time: frame.time, points: frame.points,
      hardBreak: frame.issues.some(issue => issue === 'absent' || issue === 'multiple' || issue === 'scene_change') })),
      { method: scheme.k, maxGapSeconds: scheme.gap, cutoffHz: scheme.cutoff, filterOrder: scheme.order })
    const identity = trackIdentity(processed.frames.map(frame => ({ time: frame.time, points: frame.processedPoints, hardBreak: frame.hardBreak })), scheme.identity)
    const trackedIdentity = scheme.identity !== 'I0_local'
    const uncertain = new Set(trackedIdentity ? identity.frames.flatMap((frame, index) => frame.corrected === 'uncertain' ? [index] : []) : [])
    const analysis = rebuild(raw, trackedIdentity ? identity.correctedPoints : processed.frames.map(frame => frame.processedPoints), uncertain)
    const direction = walkingDirection(analysis.frames)
    let evidence: GaitEvidence | null = null
    let m02: { value: number } | null = null
    let reason = direction === 'left' || direction === 'right' ? '' : `方向/视角=${direction}`
    let segments = metricSegments(analysis, 'M02', scheme.segment)
    if (direction === 'left' || direction === 'right') {
      if (scheme.segment === 'G0_global') {
        const window = recommendWindow(analysis)
        evidence = detectContacts(analysis, window.start, window.end, direction === 'left' ? -1 : 1)
        const result = readGait('M02', evidence, null)
        m02 = result.reading; reason = result.reason || evidence.reason || ''
        segments = [{ startIndex: analysis.frames.findIndex(frame => frame.time === window.start), endIndex: analysis.frames.findIndex(frame => frame.time === window.end),
          start: window.start, end: window.end, duration: window.end - window.start, frames: analysis.frames.filter(frame => frame.time >= window.start && frame.time <= window.end).length,
          coverage: analysis.quality.coverage, reason: '生产 recommendWindow' }]
      } else {
        const result = recoverGaitMetric(analysis, 'M02', scheme.segment, direction === 'left' ? -1 : 1, null)
        evidence = result.evidence; m02 = result.reading; reason = result.reason || result.evidence?.reason || ''
      }
    }
    const m03 = evidence ? readGait('M03', evidence, null) : { reading: null, reason: '缺少事件证据；且未提供实测距离。', steps: 0 }
    const failure = classifyFailure(direction, evidence, m02, uncertain.size, segments.length)
    const row = { experiment: scheme.id, video, group: category(video), model: scheme.model, preprocessing: 'V0_production',
      keypointScheme: scheme.k, maxGapMs: scheme.gap * 1000, cutoffHz: scheme.cutoff, filterOrder: scheme.order,
      identityScheme: scheme.identity, segmentScheme: scheme.segment, qualityConfidence: analysis.quality.confidence,
      qualityCoverage: analysis.quality.coverage, direction, segmentCount: segments.length, selectedSegmentSeconds: segments[0]?.duration ?? null,
      candidateEvents: evidence?.events.length ?? 0, gaitGrade: evidence?.grade ?? null, m02: m02?.value ?? null, m03: m03.reading?.value ?? null,
      m03Reason: m03.reason, repairedRanges: processed.repairedRanges.length, uncertainIdentityFrames: uncertain.size,
      reviewBurden: (evidence?.events.length ?? 0) + (trackedIdentity ? uncertain.size : evidence?.events.filter(event => event.identity === 'UNKNOWN').length ?? 0), failureModule: failure.module, failureCategory: failure.category,
      reason, videoSha256: raw.videoSha256, modelSha256: raw.modelSha256, delegate: raw.delegate }
    rows.push(row)
    detailed.push({ ...row, quality: analysis.quality, segments, identityIntervals: identity.intervals, repaired: processed.repairedRanges,
      events: evidence?.events ?? [], identityTotalCost: identity.totalCost })
  }
}

const primaryVideos = [...full.keys()].filter(video => /LJMU-side-bright|LJMU-side-left|LJMU-side-walk|side-crop|oblique/i.test(video))
const kMatrix: Record<string, unknown>[] = []
for (const video of primaryVideos) {
  const raw = full.get(video)!
  const variants: { method: RepairMethod; gaps: number[]; cutoffs: number[]; orders: (2 | 4)[] }[] = [
    { method: 'K0_raw', gaps: [.1], cutoffs: [5], orders: [2] }, { method: 'K1_flag', gaps: [.1], cutoffs: [5], orders: [2] },
    { method: 'K2_linear', gaps: [.067, .1, .15], cutoffs: [5], orders: [2] }, { method: 'K3_cubic', gaps: [.067, .1, .15], cutoffs: [5], orders: [2] },
    { method: 'K4_butterworth', gaps: [.1], cutoffs: [3, 5, 7], orders: [2, 4] },
    { method: 'K5_linear_butterworth', gaps: [.067, .1, .15], cutoffs: [3, 5, 7], orders: [2, 4] },
  ]
  for (const variant of variants) for (const gap of variant.gaps) for (const cutoff of variant.cutoffs) for (const order of variant.orders) {
    const result = processKeypoints(raw.frames.map(frame => ({ time: frame.time, points: frame.points,
      hardBreak: frame.issues.some(issue => issue === 'absent' || issue === 'multiple' || issue === 'scene_change') })),
      { method: variant.method, maxGapSeconds: gap, cutoffHz: cutoff, filterOrder: order })
    const flags = result.frames.flatMap(frame => Object.values(frame.flags).flat())
    kMatrix.push({ video, group: category(video), method: variant.method, maxGapMs: gap * 1000, cutoffHz: cutoff, filterOrder: order,
      repairedRanges: result.repairedRanges.length, interpolatedFlags: flags.filter(flag => flag === 'interpolated').length,
      filteredFlags: flags.filter(flag => flag === 'filtered').length, remainingMissingFlags: flags.filter(flag => flag === 'missing').length })
  }
}

function svgFor(video: string, method: RepairMethod) {
  const raw = full.get(video)!
  const result = processKeypoints(raw.frames.map(frame => ({ time: frame.time, points: frame.points })),
    { method, maxGapSeconds: .1, cutoffHz: 5, filterOrder: 2 })
  const values = result.frames.map(frame => ({ t: frame.time, raw: frame.rawPoints[27]?.y ?? null, processed: frame.processedPoints[27]?.y ?? null }))
  const width = 1000, height = 280, x0 = values[0].t, span = Math.max(.001, values.at(-1)!.t - x0)
  const polyline = (key: 'raw' | 'processed') => values.map(value => value[key] === null ? null : `${50 + (value.t - x0) / span * 900},${30 + value[key]! * 210}`)
    .reduce<string[]>((paths, point) => { if (point === null) paths.push(''); else paths[paths.length - 1] = `${paths.at(-1) ?? ''} ${point}`.trim(); return paths }, [''])
    .filter(Boolean).map(points => `<polyline points="${points}" fill="none" stroke="${key === 'raw' ? '#d97706' : '#0f766e'}" stroke-width="2"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="50" y="20" font-family="sans-serif" font-size="14">${method} · left ankle y · source PTS</text>${polyline('raw')}${polyline('processed')}<text x="760" y="20" fill="#d97706">raw</text><text x="820" y="20" fill="#0f766e">processed</text></svg>`
}
const graphVideo = primaryVideos.find(video => video.includes('LJMU-side-bright'))!
for (const method of ['K2_linear', 'K3_cubic', 'K4_butterworth', 'K5_linear_butterworth'] as RepairMethod[]) {
  fs.writeFileSync(path.join(figures, `stage86-phase2-${method}.svg`), svgFor(graphVideo, method))
}

const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
const csvColumns = Object.keys(rows[0])
const csv = '\uFEFF' + [csvColumns.map(quote).join(','), ...rows.map(row => csvColumns.map(column => quote(row[column])).join(','))].join('\n')
fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE2_RESULTS.csv'), csv)
const preprocessing = load<Record<string, unknown>>(path.join(outputRoot, 'preprocessing/summary.json'))
const diagnosticsRows = [...listJson(path.join(rawRoot, 'full/V0_production')), ...listJson(path.join(rawRoot, 'lite/V0_production')), ...listJson(path.join(rawRoot, 'heavy/V0_production'))].map(file => diagnostics(load<RawFile>(file)))
const payload = { generatedAt: new Date().toISOString(), preprocessing, diagnostics: diagnosticsRows, kMatrix, experiments: detailed,
  labels: { status: 'development_only', source: 'stage 8.5 single-annotator references; not independent ground truth', independentAccuracy: 'BLOCKED' },
  parameterRationale: { gapsMs: [67, 100, 150], filterCutoffHz: [3, 5, 7], filterOrders: [2, 4],
    note: 'Engineering sweep tied to source time and Nyquist; Hii et al. parameters were not copied.' } }
fs.writeFileSync(path.join(docs, 'STAGE_8_6_PHASE2_RESULTS.json'), JSON.stringify(payload, null, 2))
console.log(JSON.stringify({ diagnostics: diagnosticsRows.length, kRuns: kMatrix.length, experiments: rows.length,
  availableM02: rows.filter(row => row.m02 !== null).length, allM03MissingWithoutDistance: rows.every(row => row.m03 === null) }, null, 2))
