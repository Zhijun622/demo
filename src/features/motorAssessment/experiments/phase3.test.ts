import { describe, expect, it } from 'vitest'
import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import type { AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import { extractGaitSignals, type GaitSignalSample } from './gaitSignals'
import { detectResearchEvents, type ResearchGaitEvent } from './gaitEventResearch'
import { computeExperimentalGaitMetric, metricDependencyMatrix } from './metricDependencies'
import { estimateResearchRhythm } from './rhythmResearch'
import { assessWalkingDirection, metricNeedsDirection } from './walkingDirectionResearch'
import { sortedAnnotation, validateGaitAnnotation, type GaitAnnotationDocument } from './gaitAnnotations'

const point = (x: number, y: number): CameraLandmark => ({ x, y, visibility: 1, presence: 1 })

function poseFrame(time: number, pelvisX = .3): AnalyzedFrame {
  const points: (CameraLandmark | null)[] = Array(33).fill(null)
  points[11] = point(pelvisX - .015, .25); points[12] = point(pelvisX + .015, .25)
  points[23] = point(pelvisX - .01, .45); points[24] = point(pelvisX + .01, .45)
  points[25] = point(pelvisX - .025, .65); points[26] = point(pelvisX + .025, .65)
  points[27] = point(pelvisX - .04, .82); points[28] = point(pelvisX + .04, .82)
  points[29] = point(pelvisX - .055, .84); points[30] = point(pelvisX + .055, .84)
  points[31] = point(pelvisX - .025, .85); points[32] = point(pelvisX + .075, .85)
  return { time, duration: 1 / 30, startedAt: 0, completedAt: 0, points, issues: [], light: null }
}

function signalSamples(seconds = 8, fps = 30): GaitSignalSample[] {
  return Array.from({ length: seconds * fps }, (_, index) => {
    const time = index / fps
    const phase = 2 * Math.PI * time
    const left = -.38 * Math.sin(phase), right = .38 * Math.sin(phase)
    const separation = Math.abs(left - right)
    const side = (x: number) => ({ heelRelativeX: x, toeRelativeX: x + .02, ankleRelativeX: x,
      ankleRelativeY: .8 + .03 * Math.cos(phase), footVelocityX: -.38 * 2 * Math.PI * Math.cos(phase),
      kneeAngleDeg: 145 + 18 * Math.sin(phase), hipAngleDeg: 165 + 8 * Math.sin(phase), quality: .95 })
    return { time, sourceFrame: index, bodyScalePx: 240, pelvisX: 300 + time * 20,
      left: side(left), right: side(right), horizontalFootSeparation: separation,
      footDistance2d: Math.hypot(separation, .06 * Math.cos(phase)), combinedInvariant: separation }
  })
}

function event(time: number, side: ResearchGaitEvent['side']): ResearchGaitEvent {
  return { time, sourceFrame: Math.round(time * 30), eventType: 'IC', side, quality: .9, evidence: [],
    continuity: 'continuous', interpolated: false, accepted: true, rejectionReason: null }
}

describe('Phase 8.6 gait signal extraction', () => {
  it('uses actual source PTS for velocity and pixel aspect for geometry', () => {
    const frames = [poseFrame(0), poseFrame(.04), poseFrame(.10)]
    frames[1] = { ...frames[1], points: frames[1].points.map((value, index) => index === 27 ? point(.28, .82) : value) }
    const samples = extractGaitSignals(frames, 1920, 1080)
    expect(samples[1].left.footVelocityX).not.toBeNull()
    expect(samples[2].time - samples[1].time).toBeCloseTo(.06)
    expect(samples[0].left.kneeAngleDeg).toBeGreaterThan(100)
    expect(samples[0].horizontalFootSeparation).not.toBeNull()
  })

  it('does not bridge a missing-point interval', () => {
    const frames = [poseFrame(0), poseFrame(1 / 30), poseFrame(2 / 30)]
    frames[1] = { ...frames[1], points: frames[1].points.map((value, index) => index === 27 ? null : value) }
    const samples = extractGaitSignals(frames, 640, 480)
    expect(samples[1].left.ankleRelativeX).toBeNull()
    expect(samples[2].left.footVelocityX).toBeNull()
  })
})

describe('Phase 8.6 event and rhythm experiments', () => {
  it.each(['C1_heel_position', 'C2_toe_position', 'C3_ankle_position', 'C4_position_velocity', 'C5_motion_state', 'C6_multi_signal'] as const)(
    '%s returns traceable research candidates without claiming contact truth', method => {
      const result = detectResearchEvents(signalSamples(), method, 1)
      expect(result.candidates.length).toBeGreaterThan(0)
      expect(result.parameters).toBeTruthy()
      expect(result.reason).toMatch(/真值|不足|候选/)
      expect(result.candidates.every(candidate => candidate.sourceFrame >= 0 && candidate.evidence.length > 0)).toBe(true)
    })

  it.each(['R1_adaptive_peaks', 'R2_autocorrelation', 'R3_dft', 'R4_multi_signal_consistency', 'R5_fusion'] as const)(
    '%s uses a continuous identity-invariant signal', method => {
      const result = estimateResearchRhythm(signalSamples(), method)
      expect(result.cadenceStepsPerMinute).not.toBeNull()
      expect(result.cadenceStepsPerMinute!).toBeGreaterThan(90)
      expect(result.cadenceStepsPerMinute!).toBeLessThan(150)
      expect(result.evidenceLevel).not.toBe('validated_technical')
    })

  it('refuses short or interrupted runs instead of forcing a cadence', () => {
    const samples = signalSamples(1)
    for (let index = 5; index < samples.length; index += 6) samples[index].combinedInvariant = null
    expect(estimateResearchRhythm(samples, 'R2_autocorrelation').cadenceStepsPerMinute).toBeNull()
  })
})

describe('Phase 8.6 direction and metric dependency decoupling', () => {
  const analysis = (frames: AnalyzedFrame[]) => ({ frames, metadata: { width: 1280, height: 720 }, quality: { coverage: 1 } } as unknown as VideoAnalysis)

  it('allows side-independent M02 rhythm to remain direction-independent', () => {
    const frames = Array.from({ length: 90 }, (_, index) => poseFrame(index / 30, .2 + index * .0025))
    const result = assessWalkingDirection(analysis(frames), 0, frames.at(-1)!.time, 'D4_metric_specific', 'M02')
    expect(result.straightWalkSupported).toBe(true)
    expect(metricNeedsDirection('M02')).toBe(false)
    expect(metricNeedsDirection('M03')).toBe(true)
  })

  it('keeps M03 null without measured distance and lets M04 use unlabeled true events', () => {
    const events = [event(0, 'UNKNOWN'), event(.5, 'UNKNOWN'), event(1.05, 'UNKNOWN'), event(1.55, 'UNKNOWN')]
    expect(computeExperimentalGaitMetric('M03', { events, distanceMeters: null }).value).toBeNull()
    const m04 = computeExperimentalGaitMetric('M04', { events })
    expect(m04.value).not.toBeNull()
    expect(m04.method).toBe('side_independent_events')
  })

  it('keeps absolute M05 asymmetry under a global label swap but exposes a mid-sequence swap', () => {
    const original = [event(0, 'left'), event(.4, 'right'), event(1, 'left'), event(1.45, 'right'), event(2.05, 'left')]
    const global = original.map(value => ({ ...value, side: value.side === 'left' ? 'right' as const : 'left' as const }))
    const middle = original.map((value, index) => index < 2 ? value : ({ ...value, side: value.side === 'left' ? 'right' as const : 'left' as const }))
    const baseline = computeExperimentalGaitMetric('M05', { events: original }).value!
    expect(computeExperimentalGaitMetric('M05', { events: global }).value).toBeCloseTo(baseline)
    expect(computeExperimentalGaitMetric('M05', { events: middle }).value).not.toBeCloseTo(baseline)
  })

  it('documents non-event dependencies for M06-M10', () => {
    expect(metricDependencyMatrix).toHaveLength(10)
    expect(metricDependencyMatrix.filter(row => ['M06', 'M07', 'M08', 'M09', 'M10'].includes(row.metric))
      .every(row => row.preciseEvents === 'not_required')).toBe(true)
  })
})

describe('Phase 8.6 annotation schema', () => {
  it('preserves source timestamps, uncertainty and development-only provenance', () => {
    const document: GaitAnnotationDocument = { schemaVersion: 1, videoId: 'v1', subjectId: null, sourcePathOrUrl: 'v1.mp4',
      sourceHash: null, annotatorId: 'developer-a', annotatorRole: 'developer', independence: 'development_only',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      events: [{ eventId: 'e2', sourceTimestampSeconds: 2, eventType: 'TO', side: 'UNKNOWN', certainty: 'uncertain' },
        { eventId: 'e1', sourceTimestampSeconds: 1, eventType: 'IC', side: 'left', certainty: 'certain' }],
      uncertainIntervals: [{ startSeconds: 1.2, endSeconds: 1.4, reason: 'foot overlap' }], notes: [] }
    expect(validateGaitAnnotation(document)).toEqual([])
    expect(sortedAnnotation(document).events.map(value => value.eventId)).toEqual(['e1', 'e2'])
  })
})
