import { describe, expect, it, vi } from 'vitest'
import { calibrateCamera, calibrationIssue, calibrationLifetimeMs, type CaptureSetup } from './calibration/cameraCalibration'
import { CaptureBuffer, syntheticFrame } from './capture/captureBuffer'
import { finishCapture } from './storage/captureRecords'
import { capturePrefix, readCaptures, saveCapture } from './storage/captureStorage'
import { captureTask, demoProfiles } from './tasks/captureTasks'
import { ButtonTrial, elapsedTime, medianButtonResponse } from './tasks/taskTiming'
import { getMotorTaskEligibility } from './taskAdaptation'

const front: CaptureSetup = { viewType: 'front', nearSide: null, width: 640, height: 480, cameraId: null, mirror: false, setupRevision: 'r1' }
const side: CaptureSetup = { ...front, viewType: 'side', nearSide: 'right' }
const inputs = { heightM: .9, distanceM: 3, tiltDeg: 0, referenceLengthM: .5, referenceLengthPx: 100, planeConfirmed: true }
const now = Date.parse('2026-11-29T00:00:00Z')

describe('stage 8.2 calibration and raw frames', () => {
  it.each([front, side])('calibrates $viewType and expires or invalidates when the setup changes', setup => {
    const calibration = calibrateCamera(setup, inputs, setup.viewType, now)
    expect(calibration).toMatchObject({ status: 'valid', metersPerPixel: .005 })
    expect(calibrationIssue(calibration, setup, now)).toBeNull()
    expect(calibrationIssue(calibration, { ...setup, setupRevision: 'moved' }, now)).toContain('已改变')
    expect(calibrationIssue(calibration, { ...setup, width: 800 }, now)).toContain('已改变')
    expect(calibrationIssue(calibration, setup, now + calibrationLifetimeMs)).toContain('已过期')
  })

  it('isolates view and laterality and refuses invalid scale', () => {
    const calibration = calibrateCamera(side, inputs, 'side', now)
    expect(calibrationIssue(calibration, front, now)).toContain('视角')
    expect(calibrationIssue(calibration, { ...side, nearSide: 'left' }, now)).toContain('视角')
    expect(calibrateCamera(front, { ...inputs, referenceLengthPx: 0 }, 'front', now)).toMatchObject({ status: 'invalid', metersPerPixel: null })
  })

  it('does not fabricate dropped frames or admit frames from the other source or before the attempt', () => {
    const buffer = new CaptureBuffer(side, 'demo', 'capture', 100)
    expect(buffer.append(syntheticFrame(99))).toBe(false)
    expect(buffer.append({ ...syntheticFrame(120), timestampMethod: 'video_frame_callback' })).toBe(false)
    expect(buffer.append(syntheticFrame(120))).toBe(true)
    expect(buffer.append(syntheticFrame(120))).toBe(false)
    expect(buffer.append(syntheticFrame(320))).toBe(true)
    expect(buffer.rawSamples[1]).toMatchObject({ frame: { nearSide: 'right', sessionTimeMs: 220, mediaTimeMs: 320 } })
    expect(buffer.summarize()).toMatchObject({ frames: 2, frameIntervalMs: 200, inferenceMs: null })
    buffer.clear()
    expect(buffer.rawSamples).toHaveLength(0)
  })
})

describe('stage 8.2 task timing', () => {
  it('calculates monotonic differences and rejects negative, duplicated and non-finite time', () => {
    expect(elapsedTime(500, 2000)).toBe(1500)
    expect([elapsedTime(3, 2), elapsedTime(5, 5), elapsedTime(0, Infinity)]).toEqual([null, null, null])
  })

  it('accepts one response, ignores pre-presentation and separates modes', () => {
    const trial = new ButtonTrial('a', 'go')
    expect(trial.respond(99)).toBeNull()
    expect(trial.present(100, 16)).toBe(true)
    expect(trial.present(110, 16)).toBe(false)
    const hit = trial.respond(300)!
    expect(hit).toMatchObject({ presentedAtMs: 100, responseAtMs: 300, durationMs: 200, status: 'response' })
    expect(trial.respond(400)).toBeNull()
    expect(medianButtonResponse('button', [hit, { ...hit, id: 'b', durationMs: 400 }])).toBe(300)
    expect(medianButtonResponse('pose', [hit, hit])).toBeNull()
  })

  it('distinguishes unseen cue, no response, withheld response, unexpected click and bad time', () => {
    expect(new ButtonTrial('a', 'go').timeout()).toMatchObject({ status: 'not_presented', durationMs: null })
    const go = new ButtonTrial('b', 'go'); go.present(500, 16)
    expect(go.respond(3100)).toMatchObject({ status: 'no_response', durationMs: null })
    const stop = new ButtonTrial('c', 'stop'); stop.present(400, 16)
    expect(stop.timeout()).toMatchObject({ status: 'withheld', durationMs: null })
    const bad = new ButtonTrial('d', 'go'); bad.present(400, 16)
    expect(bad.respond(399)).toMatchObject({ status: 'invalid_timing', durationMs: null })
    const unexpected = new ButtonTrial('e', 'stop'); unexpected.present(400, 16)
    expect(unexpected.respond(600)).toMatchObject({ status: 'unexpected_response', durationMs: null, responseAtMs: 600 })
    const stalled = new ButtonTrial('f', 'go'); stalled.present(400, 500)
    expect(stalled.invalidateTiming()).toMatchObject({ status: 'invalid_timing', presentationWindowMs: 500, durationMs: null })
  })
})

function record(taskId: 'walk_10m' | 'stand_quiet' = 'walk_10m', frames = 3) {
  const profile = demoProfiles[0]
  const eligible = getMotorTaskEligibility(profile, taskId)
  if (eligible.status !== 'eligible') throw new Error(eligible.reason)
  const setup = taskId === 'walk_10m' ? side : front
  const buffer = new CaptureBuffer(setup, 'demo', 'id', 100)
  for (let i = 0; i < frames; i++) buffer.append(syntheticFrame(100 + i * 40))
  return {
    id: 'id', profile, source: 'demo' as const, cycleId: 'validation-a' as const,
    task: { ...captureTask(taskId, eligible.setup), id: taskId },
    capture: { ...setup, ...buffer.summarize(), captureSessionId: 'id', modelLoadMs: null, cameraStartMs: null },
    calibration: calibrateCamera(setup, inputs, 'calibration', now),
    completion: 'completed' as const, startAtMs: 100, endAtMs: 10100,
    startedAt: new Date(now).toISOString(), endedAt: new Date(now + 10000).toISOString(),
    timing: { mode: 'operator_timing' as const, routeConfirmed: taskId === 'walk_10m', physicalDistanceM: taskId === 'walk_10m' ? 10 as const : null },
  }
}

function localMemory() {
  const data = new Map<string, string>()
  return {
    get length() { return data.size },
    clear: () => data.clear(), getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null, removeItem: (key: string) => data.delete(key),
    setItem: vi.fn((key: string, value: string) => { data.set(key, value) }),
  }
}

describe('stage 8.2 persistence and result status', () => {
  it('derives M01 only from confirmed physical length and M13 from manual endpoints', () => {
    expect(finishCapture(record()).session.results[0]).toMatchObject({ metricId: 'M01', value: 1, status: 'valid' })
    expect(finishCapture(record('stand_quiet')).session.results[0]).toMatchObject({ metricId: 'M13', value: 10, status: 'valid' })
    expect(finishCapture({ ...record(), timing: { mode: 'operator_timing', routeConfirmed: false, physicalDistanceM: null } })
      .session.results[0]).toMatchObject({ status: 'incomplete' })
  })

  it('keeps cancellations, safety stops, no frames and abnormal timing separate from zero', () => {
    const cancelled = finishCapture({ ...record(), completion: 'cancelled' })
    expect(cancelled).toMatchObject({ completion: 'cancelled', timing: { durationMs: null }, session: { results: [{ status: 'incomplete' }] } })
    expect(finishCapture({ ...record('stand_quiet'), completion: 'unsafe_stop' }).session.results[0]).toMatchObject({ status: 'unsafe_stop' })
    expect(finishCapture(record('stand_quiet', 0)).session.results[0]).toMatchObject({ status: 'incomplete' })
    expect(finishCapture({ ...record(), endAtMs: NaN }).session.results[0]).toMatchObject({ status: 'invalid' })
  })

  it('reads after serialization and isolates source, profile and cycle', () => {
    const storage = localMemory()
    const entry = finishCapture(record())
    const filter = { profileId: entry.session.profileId, source: 'demo' as const, cycleId: 'validation-a' as const }
    saveCapture(entry, storage)
    expect(readCaptures(filter, storage).records).toEqual([entry])
    expect(readCaptures({ ...filter, source: 'camera' }, storage).records).toEqual([])
    expect(readCaptures({ ...filter, profileId: demoProfiles[1].profileId }, storage).records).toEqual([])
    expect(readCaptures({ ...filter, cycleId: 'validation-b' }, storage).records).toEqual([])
    storage.setItem(capturePrefix + 'demo:' + filter.profileId + ':validation-a:broken', '{')
    expect(readCaptures(filter, storage)).toMatchObject({ records: [entry], message: expect.stringContaining('损坏') })
  })

  it.each(['walk_10m', 'stand_quiet'] as const)('retries %s after quota failure with one durable result', taskId => {
    const storage = localMemory()
    const entry = finishCapture(record(taskId))
    storage.setItem.mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
    expect(() => saveCapture(entry, storage)).toThrow()
    expect(storage.length).toBe(0)
    saveCapture(entry, storage)
    saveCapture(entry, storage)
    expect(storage.length).toBe(1)
    expect(storage.setItem).toHaveBeenCalledTimes(2)
  })

  it('rejects zero-frame camera records and attempts to persist raw points', () => {
    const storage = localMemory()
    const entry = finishCapture({ ...record('stand_quiet', 0), source: 'camera' })
    expect(() => saveCapture(entry, storage)).toThrow('实际视频帧')
    const extra = { ...finishCapture(record()), points: syntheticFrame(0).points }
    expect(() => saveCapture(extra, storage)).toThrow('关键点')
    expect(storage.length).toBe(0)
  })
})
