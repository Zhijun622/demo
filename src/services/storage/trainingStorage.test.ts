import { afterEach, expect, it, vi } from 'vitest'
import { clearTrainingSessions, readTrainingSessions, saveTrainingSession, trainingPrefix } from './trainingStorage'
import type { TrainingSession } from '../../types/training'
import { TrainingAttempt } from '../../features/training/trainingRecorder'
import { buildReport } from '../../features/report/reportCalculator'
import { emptyCase } from './storageService'

afterEach(() => vi.unstubAllGlobals())
const record: TrainingSession = {
  id: 'one', profileId: 'demo-xiaohe', cycleId: 'local-demo', gameId: 'star-reach', source: 'demo',
  startTime: '2026-11-27T10:00:00Z', endTime: '2026-11-27T10:01:00Z', durationSeconds: 60,
  totalTargets: 2, completedTargets: 1, successRate: 0.5, score: 1, metrics: { averageReachRatio: 0.8 }
}

function storage() {
  const values = new Map<string, string>([['unrelated', 'keep']])
  vi.stubGlobal('localStorage', {
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key)
  })
  return values
}

it('persists source and metrics and makes retried saves idempotent', () => {
  storage()
  saveTrainingSession(record)
  saveTrainingSession(record)
  saveTrainingSession({ ...record, id: 'two', source: 'camera', cycleId: 'local-camera' })
  expect(readTrainingSessions().sessions).toHaveLength(2)
  expect(readTrainingSessions().sessions.find(s => s.id === 'one')).toEqual(record)
  expect(readTrainingSessions().sessions.find(s => s.id === 'two')?.source).toBe('camera')
})

it('isolates corrupt records and clears only owned training keys', () => {
  const values = storage()
  saveTrainingSession(record)
  values.set(trainingPrefix + 'bad', '{')
  expect(readTrainingSessions().sessions).toEqual([record])
  expect(readTrainingSessions().message).toBeTruthy()
  clearTrainingSessions()
  expect(values.get('unrelated')).toBe('keep')
  expect(readTrainingSessions().sessions).toEqual([])
})

it('rejects impossible statistics and preserves a failed save for retry', () => {
  storage()
  expect(() => saveTrainingSession({ ...record, completedTargets: 3 })).toThrow()
  vi.stubGlobal('localStorage', { setItem: () => { throw new Error('QuotaExceeded') } })
  expect(() => saveTrainingSession(record)).toThrow('QuotaExceeded')
})

it.each([7, -1, .5])('rejects invalid return count %s and retains original invalid history outside the report', count => {
  const values = storage()
  const valid: TrainingSession = { ...record, gameId: 'penguin-delivery', metrics: { returnedToCenterCount: 1 } }
  const invalid = { ...valid, id: 'invalid', metrics: { returnedToCenterCount: count } }
  saveTrainingSession(valid)
  expect(() => saveTrainingSession(invalid)).toThrow('训练记录校验失败')
  const raw = JSON.stringify(invalid)
  values.set(trainingPrefix + invalid.id, raw)
  const read = readTrainingSessions()
  expect(read.sessions).toEqual([valid])
  expect(read.message).toContain('格式异常')
  expect(buildReport('demo', emptyCase, null, read.sessions).sessions.map(s => s.id)).toEqual([valid.id])
  expect(values.get(trainingPrefix + invalid.id)).toBe(raw)
})

it('cancels an ungranted or unstarted capture without allocating an ID or storing a record', () => {
  storage()
  const randomUUID = vi.spyOn(crypto, 'randomUUID')
  try {
    const attempt = new TrainingAttempt('camera')
    expect(attempt.finish(record)).toBeNull()
    attempt.receiveVideoFrame()
    expect(attempt.finish(record)).toBeUndefined()
    expect(randomUUID).not.toHaveBeenCalled()
    expect(readTrainingSessions().sessions).toHaveLength(0)
  } finally {
    randomUUID.mockRestore()
  }
})

it.each([
  ['camera', 0, 0],
  ['camera', 0, 3],
  ['camera', 1, 3],
  ['demo', 1, 3],
] as const)('persists one %s session with %s hits and %s seconds, including no usable pose', (source, completedTargets, durationSeconds) => {
  storage()
  const attempt = new TrainingAttempt(source)
  if (source === 'camera') attempt.receiveVideoFrame()
  const input = { ...record, completedTargets, durationSeconds, metrics: {} }
  const saved = attempt.finish(input)!
  expect(saved).toMatchObject({ source, completedTargets, durationSeconds, score: completedTargets })
  const setItem = localStorage.setItem
  localStorage.setItem = () => { throw new Error('QuotaExceeded') }
  expect(() => saveTrainingSession(saved)).toThrow()
  localStorage.setItem = setItem
  saveTrainingSession(saved)
  saveTrainingSession(saved)
  expect(attempt.finish(input)).toBeUndefined()
  expect(readTrainingSessions().sessions).toEqual([saved])
})
