import { describe, expect, it } from 'vitest'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import type { AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import { correctedModelRecord, executePhase5Metric, selectPhase5Rhythm, splitWalkingEvidence } from './phase5Execution'
import type { RhythmEstimate } from './rhythmResearch'

const point = (x: number, y: number) => ({ x, y, visibility: 1, presence: 1 })
function walking(): VideoAnalysis {
  const frames: AnalyzedFrame[] = Array.from({ length: 120 }, (_, index) => {
    const time = index / 30, phase = 2 * Math.PI * time * 2
    const points = Array(33).fill(null)
    points[0] = point(.45 + index * .001, .1)
    points[11] = point(.45 + index * .001, .25); points[12] = point(.455 + index * .001, .25)
    points[23] = point(.45 + index * .001, .5); points[24] = point(.455 + index * .001, .5)
    points[25] = point(.45 + index * .001 + .03 * Math.sin(phase), .68)
    points[26] = point(.455 + index * .001 - .03 * Math.sin(phase), .68)
    points[27] = point(.45 + index * .001 + .06 * Math.sin(phase), .86)
    points[28] = point(.455 + index * .001 - .06 * Math.sin(phase), .86)
    points[29] = point(.45 + index * .001 + .06 * Math.sin(phase), .88)
    points[30] = point(.455 + index * .001 - .06 * Math.sin(phase), .88)
    points[31] = point(.46 + index * .001 + .07 * Math.sin(phase), .9)
    points[32] = point(.465 + index * .001 - .07 * Math.sin(phase), .9)
    return { time, duration: 1 / 30, startedAt: 0, completedAt: 0, points, issues: [], light: null }
  })
  return { metadata: { duration: 4, width: 640, height: 360, bytes: 1, estimatedFrameRate: 30, totalFrames: 120,
    method: 'webcodecs_pts', firstTime: 0 }, frames, delegate: 'CPU', quality: { status: 'ready', confidence: 'A', reasons: [],
      coverage: 1, gaps: 0, rejectedTimestamps: 0, intervals: [], processedRate: 30 } }
}

function standingSide(): VideoAnalysis {
  const data = walking()
  const anchor = data.frames[0].points
  return { ...data, frames: data.frames.map(frame => ({ ...frame, points: anchor })) }
}

const rhythm = (method: RhythmEstimate['method'], value: number): RhythmEstimate => ({ method, cadenceStepsPerMinute: value,
  periodSeconds: 60 / value, evidenceLevel: 'research_candidate', confidence: .8, sourceTimes: [], reason: '',
  harmonicAmbiguity: false, resampling: null, parameters: {} })

describe('Phase 8.6 Phase 5 metric-independent execution', () => {
  it('separates walking, side view, direction, periodicity and precise events', () => {
    const evidence = splitWalkingEvidence(walking())
    expect(evidence.personPresent).toBe(true)
    expect(evidence.sideViewSupported).toBe(true)
    expect(evidence.periodicMotion).toBe(true)
  })

  it('does not accept a side-view standing sequence as walking cadence', () => {
    const evidence = splitWalkingEvidence(standingSide())
    expect(evidence.sideViewSupported).toBe(true)
    expect(evidence.continuousWalking).toBe(false)
    expect(executePhase5Metric({ metric: 'M02', analysis: standingSide(), scheme: 'A4_adaptive_metric',
      protocolApplicable: false }).value).toBeNull()
  })

  it('lets M02 use a periodic signal without requiring precise foot contacts', () => {
    const result = executePhase5Metric({ metric: 'M02', analysis: walking(), scheme: 'A4_adaptive_metric', protocolApplicable: true })
    expect(result.value).not.toBeNull()
    expect(result.failureReasons).toEqual([])
  })

  it('keeps M03 unmeasurable without a measured distance', () => {
    const result = executePhase5Metric({ metric: 'M03', analysis: walking(), scheme: 'A4_adaptive_metric', protocolApplicable: true })
    expect(result.value).toBeNull()
    expect(result.firstFailure?.code).toBe('F08')
  })

  it('does not call a protocol false acceptance a protocol pass', () => {
    expect(correctedModelRecord({ protocolApplicable: true, protocolPassed: true, value: 120 })).toMatchObject({
      numericOutput: true, protocolFalseAcceptance: false, logicallyConsistent: true,
    })
    expect(correctedModelRecord({ protocolApplicable: false, protocolPassed: false, value: 120 })).toMatchObject({
      numericOutput: true, protocolFalseAcceptance: true, logicallyConsistent: false,
    })
  })

  it('keeps conflicting R0-R3 estimates in needs-review state', () => {
    expect(selectPhase5Rhythm([rhythm('R0_production', 80), rhythm('R2_autocorrelation', 150)]).status).toBe('needs_review')
    expect(selectPhase5Rhythm([rhythm('R0_production', 120), rhythm('R2_autocorrelation', 126)]).status).toBe('research_candidate')
  })
})
