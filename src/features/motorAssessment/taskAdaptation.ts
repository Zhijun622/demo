import type { GmfcsLevel, MotorAssessmentProfile, MotorTaskId, MotorTaskSetup } from '../../types/motorAssessment'

const tasks = {
  walk_10m: { posture: 'mobile', levels: ['I', 'II', 'III'] },
  walk_side: { posture: 'mobile', levels: ['I', 'II', 'III'] },
  walk_front: { posture: 'mobile', levels: ['I', 'II', 'III'] },
  seated_reach_bilateral: { posture: 'seated', levels: ['I', 'II', 'III', 'IV', 'V'] },
  stand_quiet: { posture: 'standing', levels: ['I', 'II', 'III', 'IV'] },
  seated_reach_forward: { posture: 'seated', levels: ['I', 'II', 'III', 'IV', 'V'] },
  seated_touch_alternating: { posture: 'seated', levels: ['I', 'II', 'III', 'IV', 'V'] },
  seated_touch_bimanual: { posture: 'seated', levels: ['I', 'II', 'III', 'IV', 'V'] },
  tug: { posture: 'mobile', levels: ['I', 'II', 'III'] },
  turn_180: { posture: 'mobile', levels: ['I', 'II', 'III'] },
  obstacle_course: { posture: 'mobile', levels: ['I', 'II', 'III'] },
  seated_go_no_go: { posture: 'seated', levels: ['I', 'II', 'III', 'IV', 'V'] },
  supported_seated_engagement: { posture: 'seated', levels: ['IV', 'V'] },
} satisfies Record<MotorTaskId, { posture: MotorTaskSetup['posture']; levels: GmfcsLevel[] }>

type TaskEligibility =
  | { status: 'eligible'; priority: 'primary' | 'secondary'; setup: MotorTaskSetup }
  | { status: 'needs_review' | 'not_applicable'; reason: string }

/** Eligibility is a planning decision. The capture privacy and supervision gates are separate. */
export function getMotorTaskEligibility(profile: MotorAssessmentProfile, taskId: MotorTaskId): TaskEligibility {
  if (profile.gmfcs.status === 'unrecorded') {
    return { status: 'needs_review', reason: '请由专业人员录入 GMFCS 等级并审核任务。' }
  }

  const { level } = profile.gmfcs
  const task = tasks[taskId]
  const supportedLevels: readonly GmfcsLevel[] = task.levels
  if (!supportedLevels.includes(level)) {
    return { status: 'not_applicable', reason: '该任务超出本版对此等级开放的任务范围。' }
  }
  const review = profile.taskReviews[taskId]
  if (!review) return { status: 'needs_review', reason: '请由专业人员按儿童实际能力审核本任务。' }
  if (review.decision === 'not_applicable') return { status: 'not_applicable', reason: review.reason }

  const { setup } = review
  if (setup.posture !== task.posture) {
    return { status: 'needs_review', reason: '审核记录中的姿势与任务版本不一致。' }
  }
  if (level === 'IV' || level === 'V') {
    const expectedSupport = task.posture === 'seated' ? 'seating' : 'standing'
    if (setup.posturalSupport !== expectedSupport ||
      (setup.aids.length === 0 && setup.physicalAssistance === 'none')) {
      return { status: 'needs_review', reason: '请记录专业人员确认的体位支撑方式。' }
    }
  }
  const priority = level === 'IV' && task.posture === 'standing' ? 'secondary' : 'primary'
  return { status: 'eligible', priority, setup }
}
