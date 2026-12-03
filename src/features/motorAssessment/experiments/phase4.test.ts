import { describe, expect, it } from 'vitest'
import type { ResearchGaitEvent } from './gaitEventResearch'
import { evaluateAnnotatedEvents, exactMedian, summarizeOutputAudit } from './phase4Evaluation'
import { researchMedian } from './rhythmResearch'
import { estimateResearchRhythm, type RhythmEstimate } from './rhythmResearch'
import { clusterSamePhase, refineResearchEvents, type ScoredResearchEvent } from './eventRefinement'
import { selectRhythmEstimate } from './adaptiveRhythm'
import { measureM01, measureM10Proxy, measurePhase4GaitMetric } from './metricExecutionResearch'
import { inspectMetricQuality } from './qualityRecovery'
import { supportsFixedSideStraight } from './walkingDirectionResearch'
import { extractGaitSignals } from './gaitSignals'
import { validateGaitAnnotation } from './gaitAnnotations'
import type { GaitSignalSample } from './gaitSignals'
import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'
import type { AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'

const event = (time: number, side: ResearchGaitEvent['side'] = 'left'): ResearchGaitEvent => ({ time,
  sourceFrame: Math.round(time * 30), eventType: 'IC', side, quality: 1, evidence: ['test'], continuity: 'continuous',
  interpolated: false, accepted: true, rejectionReason: null })

function signals(seconds = 6, fps = 30, stepHz = 2): GaitSignalSample[] {
  return Array.from({ length: seconds * fps }, (_, index) => {
    const time = index / fps, phase = 2 * Math.PI * stepHz * time
    const left = .38 * Math.sin(phase / 2), right = -.38 * Math.sin(phase / 2)
    const invariant = .7 + .25 * Math.cos(phase) + .04 * Math.cos(phase * 2)
    const side = (x: number) => ({ heelRelativeX: x, toeRelativeX: x + .02, ankleRelativeX: x,
      ankleRelativeY: .8, footVelocityX: .38 * Math.PI * stepHz * Math.cos(phase / 2), kneeAngleDeg: 145,
      hipAngleDeg: 165, quality: .95 })
    return { time, sourceFrame: index, bodyScalePx: 200, pelvisX: 100 + index, left: side(left), right: side(right),
      horizontalFootSeparation: invariant, footDistance2d: invariant, combinedInvariant: invariant }
  })
}

const rhythm = (method: RhythmEstimate['method'], value: number | null, confidence = .8): RhythmEstimate => ({ method,
  cadenceStepsPerMinute: value, periodSeconds: value ? 60 / value : null, evidenceLevel: value ? 'research_candidate' : 'unmeasurable',
  confidence: value ? confidence : null, sourceTimes: [], reason: '', harmonicAmbiguity: false, resampling: null, parameters: {} })

const landmark = (x: number, y: number): CameraLandmark => ({ x, y, visibility: 1, presence: 1 })
function frame(time: number): AnalyzedFrame {
  const points: (CameraLandmark | null)[] = Array(33).fill(null)
  ;[11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32].forEach((index, offset) => { points[index] = landmark(.4 + offset * .005, .2 + offset * .04) })
  return { time, duration: 1 / 30, startedAt: 0, completedAt: 0, points, issues: [], light: null }
}

describe('Phase 8.6 Phase 4 evaluation corrections', () => {
  it('rejects the known oblique scale drift while retaining stable side-walk evidence', () => {
    expect(supportsFixedSideStraight({ bodyDisplacement: 2, linearity: .9, scaleRatio: .823, sideViewSupported: true })).toBe(false)
    expect(supportsFixedSideStraight({ bodyDisplacement: 2, linearity: .9, scaleRatio: 1.04, sideViewSupported: true })).toBe(true)
  })

  it('uses the arithmetic mean for an even-sized median', () => {
    expect(exactMedian([1, 2, 8, 10])).toBe(5)
    expect(researchMedian([1, 2, 8, 10])).toBe(5)
  })

  it('matches events one-to-one and ignores candidates outside the annotated interval', () => {
    const result = evaluateAnnotatedEvents({ references: [
      { time: 1, eventType: 'IC', side: 'left' }, { time: 2, eventType: 'IC', side: 'left' },
    ], candidates: [event(.2), event(.96), event(1.02), event(2.04), event(2.8)],
    annotatedIntervals: [{ start: .5, end: 2.5 }], moduleExecuted: true })[0]
    expect(result.conditional).toEqual({ references: 2, candidates: 3, truePositive: 2, falsePositive: 1, falseNegative: 0 })
  })

  it('retains references as end-to-end false negatives when the event module does not run', () => {
    const result = evaluateAnnotatedEvents({ references: [{ time: 1, eventType: 'IC', side: 'right' }], candidates: [],
      annotatedIntervals: [{ start: 0, end: 2 }], moduleExecuted: false, notExecutedReason: 'direction_unknown' })[0]
    expect(result.conditional).toBeNull()
    expect(result.endToEnd.references).toBe(1)
    expect(result.endToEnd.falseNegative).toBe(1)
    expect(result.notExecutedReason).toBe('direction_unknown')
  })

  it('reports distinct output rates instead of one success label', () => {
    const result = summarizeOutputAudit([
      { eligible: true, value: 120, status: 'research_candidate', manualEventMarkersUsed: false, independentlyValidatedWithinError: null, finalValueKnownWrong: null },
      { eligible: true, value: 130, status: 'needs_review', manualEventMarkersUsed: false, independentlyValidatedWithinError: null, finalValueKnownWrong: null },
      { eligible: true, value: null, status: 'unmeasurable', manualEventMarkersUsed: false, independentlyValidatedWithinError: null, finalValueKnownWrong: null },
      { eligible: false, value: null, status: 'unmeasurable', manualEventMarkersUsed: false, independentlyValidatedWithinError: null, finalValueKnownWrong: null },
    ])
    expect(result.numericOutputRate).toBeCloseTo(2 / 3)
    expect(result.researchCandidateOutputRate).toBeCloseTo(1 / 3)
    expect(result.needsReviewOutputRate).toBeCloseTo(1 / 3)
    expect(result.independentlyValidatedWithinErrorRate).toBeNull()
    expect(result.protocolFalseAcceptanceRate).toBe(0)
  })
})

describe('Phase 8.6 Phase 4 event and rhythm refinements', () => {
  it('keeps C6 as the raw baseline and makes C7-C12 filters traceable', () => {
    const samples = signals()
    const result = refineResearchEvents(samples, 1, estimateResearchRhythm(samples, 'R5_fusion'), 'C12_selected_combination')
    expect(result.rawCandidates.length).toBeGreaterThan(0)
    expect(result.events.length).toBeLessThanOrEqual(result.rawCandidates.length)
    expect([...result.events, ...result.rejected].every(value => value.sourceFrame >= 0)).toBe(true)
  })

  it('clusters only same-side same-phase duplicates and never forces alternation', () => {
    const scored = (time: number, side: ResearchGaitEvent['side'], score: number): ScoredResearchEvent =>
      ({ ...event(time, side), score, refinementEvidence: [] })
    const result = clusterSamePhase([scored(0, 'left', .8), scored(.1, 'left', .7), scored(.12, 'right', .9), scored(.6, 'left', .9)])
    expect(result.events.map(value => value.side)).toEqual(['left', 'right', 'left'])
    expect(result.rejected).toHaveLength(1)
  })

  it('selects the step-period autocorrelation peak instead of blindly returning the full gait cycle', () => {
    const result = estimateResearchRhythm(signals(8, 30, 2), 'R2_autocorrelation')
    expect(result.cadenceStepsPerMinute).toBeCloseTo(120, -1)
    expect(result.parameters.localPeakSelection).toBeTruthy()
  })

  it('does not blindly double a clean 60 steps/min periodic signal', () => {
    const result = estimateResearchRhythm(signals(8, 30, 1), 'R2_autocorrelation')
    expect(result.cadenceStepsPerMinute).toBeCloseTo(60, -1)
  })

  it('flags a strong half/full-cycle competition for review', () => {
    const mixed = signals(8, 30, 1).map(sample => {
      const value = Math.cos(2 * Math.PI * sample.time) + 3 * Math.cos(4 * Math.PI * sample.time)
      return { ...sample, combinedInvariant: value }
    })
    const result = estimateResearchRhythm(mixed, 'R2_autocorrelation')
    expect(result.harmonicAmbiguity).toBe(true)
    expect(result.evidenceLevel).toBe('needs_review')
  })

  it('refuses short and non-periodic autocorrelation signals', () => {
    expect(estimateResearchRhythm(signals(1, 30, 2), 'R2_autocorrelation').cadenceStepsPerMinute).toBeNull()
    const noise = signals(6).map((sample, index) => ({ ...sample, combinedInvariant: ((index * 37) % 101) / 100 }))
    expect(estimateResearchRhythm(noise, 'R2_autocorrelation').evidenceLevel).not.toBe('validated_technical')
  })

  it('keeps conflicts in review instead of treating correlated methods as independent truth', () => {
    const result = selectRhythmEstimate('S4_conflict_review', rhythm('R0_production', 120), [rhythm('R2_autocorrelation', 62), rhythm('R5_fusion', 124)])
    expect(result.status).toBe('needs_review')
    expect(result.selected).not.toBeNull()
  })
})

describe('Phase 8.6 Phase 4 metric decoupling and quality recovery', () => {
  it('measures M01 from distance and time without foot events', () => {
    expect(measureM01(10, 2, 14).value).toBeCloseTo(10 / 12)
    expect(measureM01(null, 2, 14).value).toBeNull()
  })

  it('rejects M03 distance-window mismatch and M04 event gaps', () => {
    const events = [event(0, 'left'), event(.5, 'right'), event(1, 'left')]
    expect(measurePhase4GaitMetric('M03', { events, distance: { meters: 2, startSeconds: .2, endSeconds: 1 } }).value).toBeNull()
    const gap = events.map((value, index) => index === 1 ? { ...value, continuity: 'gap_nearby' as const } : value)
    expect(measurePhase4GaitMetric('M04', { events: gap }).value).toBeNull()
  })

  it('keeps a global M05 label swap invariant and flags explicit local identity evidence', () => {
    const events = [event(0, 'left'), event(.4, 'right'), event(1, 'left'), event(1.5, 'right')]
    const swapped = events.map(value => ({ ...value, side: value.side === 'left' ? 'right' as const : 'left' as const }))
    expect(measurePhase4GaitMetric('M05', { events }).value).toBeCloseTo(measurePhase4GaitMetric('M05', { events: swapped }).value!)
    expect(measurePhase4GaitMetric('M05', { events: events.map((value, index) => index === 2 ? { ...value, evidence: ['identity swap suspected'] } : value) }).status).toBe('needs_review')
  })

  it('uses metric-specific points and never bridges a hard scene break', () => {
    const frames = Array.from({ length: 20 }, (_, index) => frame(index / 30))
    frames[5] = { ...frames[5], points: frames[5].points.map((value, index) => index >= 28 ? null : value) }
    frames[12] = { ...frames[12], issues: ['scene_change'] }
    const analysis = { frames, metadata: { width: 640, height: 480 }, quality: { coverage: 1 } } as unknown as VideoAnalysis
    const m06 = inspectMetricQuality(analysis, 'M06', true)
    expect(m06.softMissingFrames).toBe(0)
    expect(m06.hardBreakFrames).toBe(1)
    expect(m06.repairedFrames).toBe(0)
  })

  it('keeps source-frame offsets and computes M10 only as a calibrated 2D proxy', () => {
    const frames = Array.from({ length: 5 }, (_, index) => frame(index / 30))
    expect(extractGaitSignals(frames, 640, 480, 20)[0].sourceFrame).toBe(20)
    const analysis = { frames, metadata: { width: 640, height: 480 } } as unknown as VideoAnalysis
    expect(measureM10Proxy(analysis, { startSeconds: 0, endSeconds: .14, nearLeft: true, groundLineY: .95 }).value).not.toBeNull()
    expect(measureM10Proxy(analysis, { startSeconds: 0, endSeconds: .14, nearLeft: true, groundLineY: 2 }).value).toBeNull()
  })

  it('accepts schema-2 source frames and rejects invalid source PTS', () => {
    const document = { schemaVersion: 2 as const, videoId: 'v', subjectId: null, sourcePathOrUrl: 'v.mp4', sourceHash: 'a',
      annotatorId: 'human', annotatorRole: 'independent', independence: 'independent' as const,
      createdAt: '2026-12-03T00:00:00.000Z', updatedAt: '2026-12-03T00:00:00.000Z',
      events: [{ eventId: 'e', sourceTimestampSeconds: 1, sourceFrame: 30, eventType: 'IC' as const, side: 'left' as const,
        certainty: 'certain' as const }], uncertainIntervals: [], annotatedIntervals: [{ startSeconds: 0, endSeconds: 2 }], notes: [] }
    expect(validateGaitAnnotation(document)).toEqual([])
    expect(validateGaitAnnotation({ ...document, events: [{ ...document.events[0], sourceTimestampSeconds: Number.NaN }] }).length).toBeGreaterThan(0)
  })
})
