import type { AssessmentTask } from '../../features/assessment/assessmentTask'
import { assessmentRules } from '../../features/assessment/assessmentProtocol'
import { checkFruitTargetHit } from '../../games/rabbitFruit/rabbitFruitRules'
import ActionGuideCharacter, { useGuidePlayback } from './ActionGuideCharacter'
import { directionSign, ease, guideShiftScale, sideText, type ChildAction } from './actionGuide'

const keepGuiding = () => {}
export function assessmentInstruction(task: AssessmentTask, started: boolean) {
  if (task.demonstrating) return task.task === 'reach' ? `抬起${sideText(task.plan.side)}手，慢慢碰苹果。`
    : task.returning ? '慢慢回到中间，坐好。' : `身体慢慢向${sideText(task.direction)}边靠一靠。`
  if (task.paused) return '休息一下，准备好再继续。'
  if (task.lost) return '请大人帮忙调一下镜头。'
  if (!started || !task.ready) return '我们先坐好。'
  const target = task.target
  if (!target) return task.task === 'reach' ? '太棒啦，完成了！' : '都完成啦！坐着休息一下。'
  if (checkFruitTargetHit(task.cursor, target, task.radius)) return '到了，轻轻停一下。'
  if (task.task === 'reach') {
    if (checkFruitTargetHit(task.cursor, target, task.radius * 1.5)) return '快碰到啦！'
    return `用${sideText(task.plan.side)}手碰一碰苹果。`
  }
  return task.returning ? '慢慢回到中间，坐好。' : `身体慢慢向${sideText(task.direction)}边靠一靠。`
}

export default function AssessmentActionGuide({ task, started, playing, finish }: {
  task: AssessmentTask; started: boolean; playing: boolean; finish: () => void
}) {
  const target = task.target
  const movementMs = 2100
  const illustrateStep = started && task.ready && task.task === 'trunk' && !!target
  const progress = useGuidePlayback(movementMs + assessmentRules.dwellMs,
    playing || (illustrateStep && !task.paused && !task.lost), playing ? finish : keepGuiding)
  const amount = playing || illustrateStep ? ease(progress * (movementMs + assessmentRules.dwellMs) / movementMs) : 1
  let action: ChildAction = { kind: 'sit', side: task.task === 'reach' ? task.plan.side : undefined }
  if (target && (playing || (started && task.ready))) {
    if (task.task === 'reach') action = { kind: 'reach', side: task.plan.side, range: task.plan.reachRange, target, amount }
    else action = { kind: 'shift', offset: directionSign(task.direction) * (task.returning ? 1 - amount : amount) * guideShiftScale(task.plan.trunkRange),
      direction: task.returning ? (task.direction === 'left' ? 'right' : 'left') : task.direction }
  }
  const instruction = playing && !started ? (task.task === 'reach' ? `抬起${sideText(task.plan.side)}手，慢慢碰苹果。`
    : `身体慢慢向${sideText(task.direction)}边靠一靠。`) : assessmentInstruction(task, started)
  return <div className="action-guide" aria-label="儿童动作示范">
    <ActionGuideCharacter action={action} />
    <p className="action-guide-instruction" role="status">{instruction}</p>
  </div>
}
