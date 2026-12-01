import { describe, expect, it } from 'vitest'
import type { AssessmentCycle, AssessmentRecord } from '../assessment/assessmentProtocol'
import { defaultAssessmentPlan } from '../assessment/assessmentProtocol'
import { completeCase, emptyCase } from '../../services/storage/storageService'
import type { TrainingSession } from '../../types/training'
import { buildReport, calculateMetricChange } from './reportCalculator'
import { selectCycle } from '../assessment/cycleView'

const pre: AssessmentRecord = {
  id: 'pre', date: '2026-11-28T01:00:00Z', phase: 'pre', profileId: completeCase.profile.id, cycleId: 'camera-cycle', source: 'camera',
  reach: { totalTargets: 4, hitTargets: 0, completionRate: 0, durationSeconds: 24, averageReachRatio: .2 },
  trunk: { totalTargets: 4, hitTargets: 2, completionRate: .5, durationSeconds: 40, averageShiftRatio: .1, maxShiftRatio: .2, returnedToCenterCount: 2 },
}
const post: AssessmentRecord = { ...pre, id: 'post', phase: 'post', date: '2026-11-28T02:00:00Z',
  reach: { ...pre.reach, hitTargets: 3, completionRate: .75 }, trunk: { ...pre.trunk, hitTargets: 1, completionRate: .25, returnedToCenterCount: 1 } }
const cycle: AssessmentCycle = { id: pre.cycleId, profileId: pre.profileId, source: 'camera', plan: defaultAssessmentPlan, pre, post }
const session: TrainingSession = {
  id: 'a', profileId: pre.profileId, cycleId: 'local-camera', gameId: 'rabbit-fruit', startTime: '2026-11-28T01:10:00Z', endTime: '2026-11-28T01:11:00Z',
  durationSeconds: 60, source: 'camera', totalTargets: 4, completedTargets: 1, successRate: .25, score: 1, metrics: {},
}

describe('training report', () => {
  it('computes signed change and suppresses relative percentages on a zero baseline', () => {
    expect(calculateMetricChange(0, 3)).toEqual({ difference: 3, percentageChange: null })
    expect(calculateMetricChange(2, 1)).toEqual({ difference: -1, percentageChange: -50 })
    expect(calculateMetricChange(2, 2)).toEqual({ difference: 0, percentageChange: 0 })
  })

  it('reads six fixture sessions and keeps their totals apart from local records', () => {
    const report = buildReport('fixture', completeCase, cycle, [session])
    expect(report.sessions.map(s => s.completedTargets)).toEqual([8, 5, 10, 7, 12, 8])
    expect(report.totalSeconds).toBe(360)
    expect(report.metrics.find(row => row.label === '上肢目标完成次数')?.change?.difference).toBe(5)
    expect(report.metrics.some(row => row.label === '成功回中次数')).toBe(false)
  })

  it('only includes the matching source, profile and assessment time window in chronological order', () => {
    const first = { ...session, id: 'first', startTime: '2026-11-28T01:05:00Z', endTime: '2026-11-28T01:05:00Z', durationSeconds: 0 }
    const report = buildReport('camera', completeCase, cycle, [
      session, first, { ...session, id: 'demo', source: 'demo' }, { ...session, id: 'other', profileId: 'another' },
      { ...session, id: 'old', startTime: '2026-11-28T00:59:00Z' }, { ...session, id: 'late', endTime: '2026-11-28T02:01:00Z' },
    ])
    expect(report.sessions.map(s => s.id)).toEqual(['first', 'a'])
    expect(report.totalSeconds).toBe(60)
    expect(report.completionRates).toEqual([{ task: '上肢触及', before: 0, after: 75 }, { task: '躯干侧移', before: 50, after: 25 }])
    expect(report.summary).toContain('减少 1 次')
  })

  it('handles incomplete and empty sources and never renders a synthetic comparison', () => {
    const partial = buildReport('camera', emptyCase, { ...cycle, post: undefined }, [session])
    expect(partial).toMatchObject({ summary: null, completionRates: [], totalSeconds: 60 })
    expect(partial.metrics.every(row => row.after === undefined && row.change === null)).toBe(true)
    const empty = buildReport('demo', emptyCase, cycle, [session])
    expect(empty).toMatchObject({ summary: null, completionRates: [], sessions: [], metrics: [], totalSeconds: 0 })
  })

  it('uses one profile-aware cycle state for navigation, assessment and reporting', () => {
    const open = { ...cycle, post: undefined }
    expect(selectCycle('camera', emptyCase, null, []).status).toBe('待开始')
    expect(selectCycle('camera', emptyCase, open, []).status).toBe('等待训练')
    expect(selectCycle('camera', emptyCase, open, [session])).toMatchObject({ status: '等待后测', postUnlocked: true })
    expect(selectCycle('camera', emptyCase, cycle, [session]).status).toBe('已完成')
    expect(selectCycle('demo', emptyCase, cycle, [session])).toMatchObject({ status: '待开始', sessions: [] })
    expect(selectCycle('fixture', completeCase, cycle, [session]).sessions).toHaveLength(6)
    const differentProfile = { ...emptyCase, profile: { ...emptyCase.profile, id: 'other-profile' } }
    expect(selectCycle('camera', differentProfile, cycle, [session])).toMatchObject({ pre: undefined, post: undefined, sessions: [] })
  })
})
