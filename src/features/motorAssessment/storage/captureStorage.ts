import type { MotorAssessmentSource } from '../../../types/motorAssessment'
import { captures, type CaptureTaskId } from '../tasks/captureTasks'
import { maxPresentationWindowMs, responseWindowMs, type ButtonTrialResult } from '../tasks/taskTiming'
import type { CaptureCycle, CaptureRecord } from './captureRecords'

export const capturePrefix = 'rehab_motor_assessment_v1:'
export const presetExample = Object.freeze({ source: 'preset' as const, taskLabel: '10 米步行', durationSeconds: 15, speed: 10 / 15 })
type CaptureFilter = { source: MotorAssessmentSource; profileId: string; cycleId: CaptureCycle }
const scope = (filter: CaptureFilter) =>
  capturePrefix + [filter.source, filter.profileId, filter.cycleId].map(encodeURIComponent).join(':') + ':'
const identity = (record: CaptureRecord) =>
  scope({ ...record.session, cycleId: record.cycleId }) + encodeURIComponent(record.session.id)

const positive = (value: number | null): value is number => value !== null && Number.isFinite(value) && value > 0
const optionalTime = (value: number | null) => value === null || Number.isFinite(value) && value >= 0
function isTrial(trial: ButtonTrialResult) {
  if (!trial || trial.mode !== 'button' || typeof trial.id !== 'string' || !['go', 'stop'].includes(trial.cue) ||
    ![trial.presentedAtMs, trial.presentationWindowMs, trial.responseAtMs, trial.durationMs].every(optionalTime)) return false
  if (trial.status === 'response') {
    return trial.cue === 'go' && trial.presentedAtMs !== null && trial.responseAtMs !== null &&
      trial.presentationWindowMs !== null && trial.presentationWindowMs <= maxPresentationWindowMs &&
      positive(trial.durationMs) && trial.durationMs <= responseWindowMs && trial.durationMs === trial.responseAtMs - trial.presentedAtMs
  }
  return trial.durationMs === null && ['no_response', 'withheld', 'unexpected_response', 'not_presented', 'invalid_timing'].includes(trial.status)
}

function privatePayload(field: string, value: unknown) {
  if (/^(points|rawSamples|landmarks|video|recording|imageData|framesData)$/i.test(field) || value instanceof Blob) {
    throw new Error('本机评估记录不能包含原始画面或关键点。')
  }
  return value
}

function isRecord(data: unknown): data is CaptureRecord {
  if (!data || typeof data !== 'object') return false
  const record = data as CaptureRecord
  const { session, capture, calibration, timing } = record
  const task = session?.protocol?.tasks?.[0]
  const result = session?.results?.[0]
  const attempt = session?.attempts?.[0]
  if (!session || !capture || !calibration || !timing || !task || !result || !attempt || !Object.hasOwn(captures, task.id)) return false
  const definition = captures[task.id as CaptureTaskId]
  return !!definition && record.schemaVersion === 1 && session.schemaVersion === 1 && typeof session.id === 'string' &&
    !!session.id && typeof session.profileId === 'string' && session.profileId.startsWith('motor-demo-') &&
    ['camera', 'demo'].includes(session.source) && ['validation-a', 'validation-b'].includes(record.cycleId) &&
    session.protocol.version === '8.2.1' && session.protocol.dictionaryVersion === '1.0' &&
    Number.isFinite(Date.parse(record.createdAt)) && Number.isFinite(Date.parse(session.startedAt)) && Number.isFinite(Date.parse(session.endedAt)) &&
    Array.isArray(session.safetyEvents) && ['clear', 'unsafe_stop'].includes(record.safety) &&
    ['completed', 'cancelled', 'unsafe_stop', 'incomplete'].includes(record.completion) &&
    ['usable', 'limited', 'no_frames'].includes(record.quality) && calibration.status === 'valid' && positive(calibration.metersPerPixel) &&
    Number.isSafeInteger(capture.frames) && capture.frames >= 0 && (session.source !== 'camera' || (capture.frames > 0 && capture.timestampMethod !== 'synthetic')) &&
    (session.source !== 'demo' || capture.frames === 0 || capture.timestampMethod === 'synthetic') &&
    record.capture.viewType === task.view && calibration.viewType === task.view && attempt.view === task.view &&
    capture.captureSessionId === attempt.takeId && capture.setupRevision === calibration.setupRevision &&
    capture.cameraId === calibration.cameraId && capture.width === calibration.width && capture.height === calibration.height &&
    capture.mirror === calibration.mirror && capture.nearSide === calibration.nearSide &&
    attempt.id === result.attemptId && attempt.taskId === task.id && attempt.calibrationId === calibration.id &&
    ['valid', 'needs_review', 'invalid', 'incomplete', 'not_applicable', 'unsafe_stop'].includes(result.status) &&
    result.metricId === definition.metric && (timing.durationMs === null || Number.isFinite(timing.durationMs) && timing.durationMs > 0) &&
    (result.status === 'valid' ? record.completion === 'completed' && typeof result.value === 'number' && positive(result.value) : !('value' in result)) &&
    (definition.mode === 'app_event' ? timing.mode === 'button' && Array.isArray(timing.trials) && timing.trials.every(isTrial)
      : timing.mode === 'operator_timing')
}

export function saveCapture(record: CaptureRecord, storage = localStorage) {
  if (!isRecord(record)) throw new Error('评估记录校验失败。摄像头记录需要实际视频帧。')
  const json = JSON.stringify(record, privatePayload)
  const key = identity(record)
  const previous = storage.getItem(key)
  if (previous !== null && previous !== json) throw new Error('同一评估编号已保存了其他内容。')
  if (previous === null) storage.setItem(key, json)
}

export function readCaptures(filter: CaptureFilter, storage?: Storage) {
  const records: CaptureRecord[] = []
  let message = ''
  try {
    const store = storage ?? localStorage
    const prefix = scope(filter)
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index)
      if (!key?.startsWith(prefix)) continue
      try {
        const data: unknown = JSON.parse(store.getItem(key) ?? 'null', privatePayload)
        if (!isRecord(data) || key !== identity(data)) throw new Error('记录损坏')
        records.push(data)
      } catch { message = '部分本地评估记录损坏，已跳过。' }
    }
    records.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } catch { message = '无法读取本地评估记录。请检查浏览器存储权限。' }
  return { records, message }
}
