import type { MotorAssessmentProfile, MotorAssessmentSession, MotorAssessmentSource, MotorAssessmentTask, MetricResult, SafetyEvent } from '../../../types/motorAssessment'
import type { CameraCalibration, CaptureSetup } from '../calibration/cameraCalibration'
import type { FrameDiagnostics } from '../capture/captureBuffer'
import { captures, type CaptureTaskId } from '../tasks/captureTasks'
import { elapsedTime, medianButtonResponse, type ButtonTrialResult } from '../tasks/taskTiming'

export type CaptureCycle = 'validation-a' | 'validation-b'
export type Completion = 'completed' | 'cancelled' | 'unsafe_stop' | 'incomplete'
export type TaskTiming =
  | { mode: 'operator_timing'; routeConfirmed: boolean; physicalDistanceM: 10 | null }
  | { mode: 'button'; trials: readonly ButtonTrialResult[] }

export interface CaptureRecord {
  schemaVersion: 1
  cycleId: CaptureCycle
  session: MotorAssessmentSession
  capture: CaptureSetup & FrameDiagnostics & {
    captureSessionId: string
    modelLoadMs: number | null
    cameraStartMs: number | null
  }
  calibration: CameraCalibration
  timing: TaskTiming & { startAtMs: number; endAtMs: number | null; durationMs: number | null }
  completion: Completion
  quality: 'usable' | 'limited' | 'no_frames'
  safety: 'clear' | 'unsafe_stop'
  createdAt: string
}

interface FinishInput {
  id: string
  profile: MotorAssessmentProfile
  source: MotorAssessmentSource
  cycleId: CaptureCycle
  task: MotorAssessmentTask & { id: CaptureTaskId }
  capture: CaptureRecord['capture']
  calibration: CameraCalibration
  completion: Completion
  startAtMs: number
  endAtMs: number
  startedAt: string
  endedAt: string
  timing: TaskTiming
  safetyEvent?: SafetyEvent
  captureIssue?: string | null
}

export function finishCapture(input: FinishInput): CaptureRecord {
  const { capture, task, calibration, timing, startAtMs, profile } = input
  const definition = captures[task.id]
  const duration = elapsedTime(startAtMs, input.endAtMs)
  const quality = capture.frames === 0 ? 'no_frames' : (capture.validPoseRate ?? 0) >= .7 ? 'usable' : 'limited'
  const operatorTask = definition.mode === 'operator_timing'
  const stage = { metricId: definition.metric, attemptId: input.id, side: null } as const
  let completion = input.completion
  let result: MetricResult
  const value = duration === null ? null : timing.mode === 'button'
    ? medianButtonResponse('button', timing.trials)
    : task.id === 'walk_10m' ? timing.routeConfirmed && timing.physicalDistanceM === 10 ? 10_000 / duration : null
      : duration / 1000
  if (completion === 'unsafe_stop') {
    result = { ...stage, status: 'unsafe_stop', confidence: null, reason: '操作人员已安全中止。' }
  } else if (completion !== 'completed' || quality === 'no_frames') {
    if (completion === 'completed') completion = 'incomplete'
    result = { ...stage, status: 'incomplete', confidence: null,
      reason: input.captureIssue ?? (completion === 'cancelled' ? '操作人员取消了本次尝试。' : '本次尝试缺少有效采集。') }
  } else if (duration === null || calibration.status !== 'valid' || input.captureIssue) {
    result = { ...stage, status: 'invalid', confidence: 'C', reason: input.captureIssue ?? '标定或计时依据无效。' }
  } else if (value === null || !Number.isFinite(value)) {
    completion = 'incomplete'
    result = { ...stage, status: 'incomplete', confidence: null, reason: '路线尚未确认，或有效按钮反应次数不足。' }
  } else if (operatorTask && quality === 'limited') {
    result = { ...stage, status: 'needs_review', confidence: 'C', reason: '已记录人工计时，人体点证据不足，指标待复核。' }
  } else {
    result = {
      ...stage, status: 'valid', confidence: 'B', value, methods: [definition.mode],
      supportingStats: timing.mode === 'button'
        ? { respondedGoTrials: timing.trials.filter(trial => trial.status === 'response').length }
        : { elapsedMs: duration, ...(timing.physicalDistanceM ? { distanceM: timing.physicalDistanceM } : {}) },
    }
  }
  const view = capture.viewType === 'front' ? { view: 'front' as const } : { view: 'side' as const, nearSide: capture.nearSide! }
  return {
    schemaVersion: 1, cycleId: input.cycleId, capture, calibration,
    timing: { ...timing, startAtMs, endAtMs: duration === null ? null : input.endAtMs,
      durationMs: completion === 'completed' ? duration : null },
    completion, quality, safety: completion === 'unsafe_stop' ? 'unsafe_stop' : 'clear', createdAt: input.endedAt,
    session: {
      schemaVersion: 1, id: input.id, profileId: profile.profileId, source: input.source,
      protocol: { id: 'motor-standardized', version: '8.2.1', dictionaryVersion: '1.0', tasks: [task],
        qualityRuleVersion: '8.2.1', qualityRuleStatus: 'pending_validation' },
      gmfcsAtSession: profile.gmfcs, startedAt: input.startedAt, endedAt: input.endedAt,
      attempts: [{
        ...view, id: input.id, taskId: task.id, variantId: task.variantId, setup: task.setup,
        takeId: capture.captureSessionId, captureSetupId: capture.setupRevision, calibrationId: calibration.id,
        endReason: completion === 'completed' ? 'completed' : completion === 'unsafe_stop' ? 'safety_stop'
          : completion === 'cancelled' ? 'abandoned' : 'technical_failure',
      }],
      results: [result], safetyEvents: input.safetyEvent ? [input.safetyEvent] : [],
    },
  }
}
