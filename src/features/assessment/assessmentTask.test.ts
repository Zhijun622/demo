import { describe, expect, it } from 'vitest'
import { assessmentRules, defaultAssessmentPlan, reachTargets, trunkDirections } from './assessmentProtocol'
import { AssessmentTask } from './assessmentTask'

const center = { x: .5, y: .54 }
function run(task: AssessmentTask, follow = true) {
  for (let time = 0; time <= task.durationMs + 2500 && !task.finished; time += 50) {
    task.accept(task.simulatedPose(follow ? task.target ?? center : center), time)
  }
}

function drive(task: AssessmentTask) {
  let now = 0
  return {
    hold(point: typeof center, ms: number) {
      for (let remaining = ms; remaining > 0; remaining -= 50) {
        now += 50
        task.accept(task.simulatedPose(point), now)
      }
    },
    lose() { now += 50; task.accept([], now) }
  }
}

describe('assessment tasks', () => {
  it.each(['left', 'right'] as const)('scores each reach target once using the %s wrist', side => {
    const first = new AssessmentTask('reach', { ...defaultAssessmentPlan, side })
    const second = new AssessmentTask('reach', first.plan)
    run(first)
    run(second)
    expect(first.reachResult()).toEqual(second.reachResult())
    expect(first.reachResult()).toMatchObject({ totalTargets: reachTargets.length, hitTargets: 4, completionRate: 1, durationSeconds: 24 })
  })

  it.each(['left', 'right', 'both'] as const)('uses the configured %s sequence and requires a stable return', direction => {
    const plan = { ...defaultAssessmentPlan, direction }
    const task = new AssessmentTask('trunk', plan)
    expect(trunkDirections(plan)).toEqual(direction === 'both' ? ['left', 'right', 'left', 'right'] : Array(4).fill(direction))
    run(task)
    expect(task.trunkResult()).toMatchObject({ hitTargets: 4, returnedToCenterCount: 4, durationSeconds: 40, outcome: 'completed' })
  })

  it('does not open another side target while the participant stays away from center', () => {
    const task = new AssessmentTask('trunk', defaultAssessmentPlan)
    const firstTarget = task.target!
    for (let time = 0; time <= 18000; time += 50) task.accept(task.simulatedPose(firstTarget), time)
    expect(task.hits).toBe(0)
    expect(task.returns).toBe(0)
    expect(task.index).toBe(0)
    expect(task.target).toEqual(center)
  })

  it('waits through old slot boundaries and presents the missing right target after delayed return', () => {
    const task = new AssessmentTask('trunk', { ...defaultAssessmentPlan, direction: 'both' })
    const input = drive(task)
    const left = task.target!
    input.hold(center, 2100)
    input.hold(left, 21000)
    expect(task.index).toBe(0)
    expect(task.hits).toBe(0)
    input.hold(center, 450)
    expect(task.hits).toBe(1)
    expect(task.direction).toBe('right')
    expect(task.target?.x).toBeGreaterThan(.5)
  })

  it('requires every return, including the last, and repeats the same sequence for both runs', () => {
    const plan = { ...defaultAssessmentPlan, direction: 'both' } as const
    for (const task of [new AssessmentTask('trunk', plan), new AssessmentTask('trunk', plan)]) {
      const input = drive(task)
      input.hold(center, 2100)
      for (const [index, direction] of trunkDirections(plan).entries()) {
        expect(task.direction).toBe(direction)
        input.hold(task.target!, 450)
        expect(task.hits).toBe(index)
        expect(task.target).toEqual(center)
        expect(task.complete).toBe(false)
        input.hold(center, 450)
        expect(task.hits).toBe(index + 1)
      }
      expect(task.complete).toBe(true)
      expect(() => task.trunkResult()).toThrow('采集尚未结束')
      input.hold(center, 40000)
      expect(task.trunkResult().outcome).toBe('completed')
    }
  })

  it.each([0, 3])('ends acquisition with %d scored rounds when the pending return times out', completed => {
    const task = new AssessmentTask('trunk', defaultAssessmentPlan)
    const input = drive(task)
    input.hold(center, 2100)
    for (let round = 0; round < completed; round++) {
      input.hold(task.target!, 450)
      input.hold(center, 450)
    }
    input.hold(task.target!, 41000)
    expect(task.finished).toBe(true)
    expect(task.complete).toBe(false)
    expect(task.index).toBe(completed)
    expect(task.trunkResult()).toMatchObject({ hitTargets: completed, returnedToCenterCount: completed, outcome: 'timed-out' })
  })

  it('discards interrupted target and center holds and stays paused after a replay', () => {
    const task = new AssessmentTask('trunk', defaultAssessmentPlan)
    const input = drive(task)
    input.hold(center, 2100)
    const target = task.target!
    input.hold(target, 250)
    input.lose()
    input.hold(target, 200)
    expect(task.returning).toBe(false)
    input.hold(target, 200)
    expect(task.returning).toBe(true)
    input.hold(center, 250)
    task.togglePause()
    task.setDemonstrating(true)
    const elapsed = task.elapsedMs
    input.hold(center, 2400)
    task.setDemonstrating(false)
    input.hold(center, 500)
    expect(task.elapsedMs).toBe(elapsed)
    expect(task.index).toBe(0)
    task.togglePause()
    input.hold(center, 250)
    expect(task.hits).toBe(0)
    input.hold(center, 200)
    expect(task.hits).toBe(1)
  })

  it('does not advance the valid clock or carry dwell across tracking loss and pause', () => {
    const task = new AssessmentTask('reach', defaultAssessmentPlan)
    const target = task.target!
    for (let time = 0; time <= 2250; time += 50) task.accept(task.simulatedPose(target), time)
    expect(task.ready).toBe(true)
    expect(task.hits).toBe(0)
    const elapsed = task.elapsedMs
    task.accept([], 2300)
    task.togglePause()
    task.accept(task.simulatedPose(target), 3000)
    expect(task.elapsedMs).toBe(elapsed)
    task.togglePause()
    task.accept(task.simulatedPose(target), 3050)
    expect(task.hits).toBe(0)
    for (let time = 3100; time <= 3050 + assessmentRules.dwellMs; time += 50) task.accept(task.simulatedPose(target), time)
    expect(task.hits).toBe(1)
  })

  it('records zero scores on a completed task without matching targets', () => {
    const task = new AssessmentTask('trunk', defaultAssessmentPlan)
    run(task, false)
    expect(task.trunkResult()).toMatchObject({ hitTargets: 0, returnedToCenterCount: 0, durationSeconds: 40, outcome: 'timed-out' })
  })
})
