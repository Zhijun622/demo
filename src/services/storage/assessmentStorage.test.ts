import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultAssessmentPlan as plan } from '../../features/assessment/assessmentProtocol'
import type { TrainingSession } from '../../types/training'
import { assessmentPrefix, clearAssessmentCycles, readAssessmentCycle, saveAssessment, sessionsDuringAssessment } from './assessmentStorage'
import { saveTrainingSession } from './trainingStorage'

const profile = 'demo-xiaohe'
const reach = { totalTargets: 4, hitTargets: 2, completionRate: .5, averageReachRatio: .3, durationSeconds: 24 }
const trunk = { totalTargets: 4, hitTargets: 2, completionRate: .5, averageShiftRatio: .08, maxShiftRatio: .12,
  returnedToCenterCount: 2, durationSeconds: 40, outcome: 'timed-out' as const }
const training: TrainingSession = {
  id: 'same-source', profileId: profile, cycleId: 'local-demo', gameId: 'rabbit-fruit', source: 'demo',
  startTime: '2026-11-27T10:01:00Z', endTime: '2026-11-27T10:02:00Z', durationSeconds: 60,
  totalTargets: 1, completedTargets: 0, successRate: 0, score: 0, metrics: {}
}
const values = new Map<string, string>()
beforeEach(() => {
  values.clear()
  vi.stubGlobal('localStorage', {
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key)
  })
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-27T10:00:00Z'))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('links two assessments under one fixed plan and filters training by time, profile, and source', () => {
  const pre = saveAssessment(profile, 'demo', plan, null, reach, trunk)
  const camera = saveAssessment(profile, 'camera', plan, null, reach, trunk)
  saveTrainingSession({ ...training, id: 'camera', source: 'camera', cycleId: 'local-camera' })
  saveTrainingSession({ ...training, id: 'different-profile', profileId: 'another' })
  saveTrainingSession({ ...training, id: 'too-early', startTime: '2026-11-27T09:59:00Z' })
  vi.setSystemTime(new Date('2026-11-27T10:03:00Z'))
  expect(() => saveAssessment(profile, 'demo', plan, pre.id, reach, trunk)).toThrow('有效训练')
  saveTrainingSession(training)
  expect(() => saveAssessment(profile, 'demo', { ...plan, side: 'right' }, pre.id, reach, trunk)).toThrow('前测配置')
  const complete = saveAssessment(profile, 'demo', plan, pre.id, reach, trunk)
  expect(readAssessmentCycle(profile, 'demo').cycle).toEqual(complete)
  expect(complete.post).toMatchObject({ phase: 'post', source: 'demo', cycleId: pre.id, reach, trunk })
  expect(sessionsDuringAssessment(complete, [training, { ...training, endTime: '2026-11-27T10:04:00Z' }])).toEqual([training])
  expect(readAssessmentCycle(profile, 'camera').cycle).toEqual(camera)
  expect(() => saveAssessment(profile, 'demo', plan, pre.id, reach, trunk)).toThrow('阶段已变化')
})

it('prevents partial results or repeated pre submits and preserves unrelated storage on reset', () => {
  expect(() => saveAssessment(profile, 'demo', plan, null, { ...reach, durationSeconds: 4 }, trunk)).toThrow('校验失败')
  expect(readAssessmentCycle(profile, 'demo').cycle).toBeNull()
  saveAssessment(profile, 'demo', plan, null, reach, trunk)
  expect(() => saveAssessment(profile, 'demo', plan, null, reach, trunk)).toThrow('阶段已变化')
  values.set('keep', 'unchanged')
  clearAssessmentCycles()
  expect([...values]).toEqual([['keep', 'unchanged']])
})

it('reports corrupted data without silently replacing it', () => {
  values.set(assessmentPrefix + profile + ':demo', '{')
  expect(readAssessmentCycle(profile, 'demo').error).toBeTruthy()
  expect(() => saveAssessment(profile, 'demo', plan, null, reach, trunk)).toThrow()
  expect(values.get(assessmentPrefix + profile + ':demo')).toBe('{')
})

it('retains a legacy pre while starting a replacement cycle, and refuses hybrid or falsely completed results', () => {
  const key = assessmentPrefix + profile + ':demo'
  const original = saveAssessment(profile, 'demo', plan, null, reach, trunk)
  const legacy = JSON.stringify({ ...original, plan: { ...plan, version: 1 } })
  values.set(key, legacy)
  expect(() => saveAssessment(profile, 'demo', plan, original.id, reach, trunk)).toThrow()
  expect(() => saveAssessment(profile, 'demo', plan, null, reach, { ...trunk, outcome: 'completed' })).toThrow('校验失败')
  const replacement = saveAssessment(profile, 'demo', plan, null, reach, trunk)
  expect(replacement.id).not.toBe(original.id)
  expect(values.get(key)).toBe(legacy)
  expect(readAssessmentCycle(profile, 'demo').cycle).toEqual(replacement)
  expect(() => saveAssessment(profile, 'demo', plan, null, reach, trunk)).toThrow('阶段已变化')
})
