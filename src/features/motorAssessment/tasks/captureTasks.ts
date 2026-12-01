import type { GmfcsLevel, MotorAssessmentProfile, MotorAssessmentTask, MotorTaskId, MotorTaskSetup } from '../../../types/motorAssessment'
import { maxPresentationWindowMs, responseWindowMs } from './taskTiming'

export const captures = {
  walk_10m: { metric: 'M01', label: '10 米步行', view: 'side', unit: '米/秒', mode: 'operator_timing' },
  stand_quiet: { metric: 'M13', label: '站立保持', view: 'front', unit: '秒', mode: 'operator_timing' },
  seated_go_no_go: { metric: 'M20', label: '红绿灯按钮反应', view: 'front', unit: '毫秒', mode: 'app_event' },
} as const
export type CaptureTaskId = keyof typeof captures
export type ReactionMode = 'button' | 'pose'

export function getCaptureDefinition(taskId: MotorTaskId) {
  return taskId in captures ? captures[taskId as CaptureTaskId] : null
}

export function captureTask(id: CaptureTaskId, setup: MotorTaskSetup): MotorAssessmentTask {
  const definition = captures[id]
  return {
    id, variantId: id === 'seated_go_no_go' ? 'button-v1' : 'operator-v1',
    view: definition.view, metricIds: [definition.metric], setup,
    instructionsVersion: '8.2.1', eventDefinitionVersion: '8.2.1',
    equipment: id === 'walk_10m' ? ['卷尺', '起点与终点标志'] : id === 'stand_quiet' ? ['脚位标志'] : ['屏幕响应按钮'],
    parameters: id === 'walk_10m' ? { timedDistanceM: 10, pace: 'comfortable' }
      : id === 'seated_go_no_go' ? { responseMode: 'button', responseWindowMs, maxPresentationWindowMs, goTrials: 3, stopTrials: 2 } : {},
  }
}

// Only fictional fixtures are selectable. These reviews are examples, never clinical entries.
export const demoProfiles: readonly MotorAssessmentProfile[] = (['I', 'II', 'III', 'IV', 'V', 'unrecorded'] as const).map(level => {
  const reviewedAt = '2026-11-29'
  if (level === 'unrecorded') return { profileId: 'motor-demo-unreviewed', gmfcs: { status: 'unrecorded' }, taskReviews: {} }
  const supported = level === 'IV' || level === 'V'
  const setup = (posture: MotorTaskSetup['posture']): MotorTaskSetup => {
    if (posture === 'seated' && supported) return {
      posture, aids: ['适配座椅'], posturalSupport: 'seating', physicalAssistance: 'positioning', supervision: 'adult_present',
    }
    if (posture === 'standing' && level === 'IV') return {
      posture, aids: ['站立支撑'], posturalSupport: 'standing', physicalAssistance: 'continuous', supervision: 'professional_present',
    }
    if (posture === 'mobile' && level === 'III') return {
      posture, aids: ['助行器'], posturalSupport: 'mobility', physicalAssistance: 'none', supervision: 'adult_present',
    }
    return { posture, aids: [], posturalSupport: 'none', physicalAssistance: 'none', supervision: 'adult_present' }
  }
  return {
    profileId: 'motor-demo-' + level, gmfcs: { status: 'professional_recorded', level: level as GmfcsLevel, recordedAt: reviewedAt },
    taskReviews: {
      ...Object.fromEntries(['walk_side','walk_front','tug','turn_180','obstacle_course'].map(id =>
        [id,{decision:'approved', reviewedAt, setup:setup('mobile')}])),
      ...Object.fromEntries(['seated_reach_bilateral','seated_reach_forward','seated_touch_alternating','seated_touch_bimanual'].map(id =>
        [id,{decision:'approved', reviewedAt, setup:setup('seated')}])),
      walk_10m: { decision: 'approved', reviewedAt, setup: setup('mobile') },
      stand_quiet: { decision: 'approved', reviewedAt, setup: setup('standing') },
      seated_go_no_go: { decision: 'approved', reviewedAt, setup: setup('seated') },
    },
  }
})

export function profileLabel(profile: MotorAssessmentProfile) {
  return profile.gmfcs.status === 'professional_recorded' ? '虚构档案 · GMFCS ' + profile.gmfcs.level : '虚构档案 · 待专业确认'
}
