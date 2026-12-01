import { calibrateReachBaseline, calculateReachRatio, checkFruitTargetHit, mapWristToReachArea } from '../../games/rabbitFruit/rabbitFruitRules'
import { calibrateTorsoBaseline, calculateTorsoCenterShift, type TorsoBaseline } from '../../games/penguinDelivery/penguinDeliveryRules'
import { cameraToDisplayFrame, maxFrameGapMs, type DisplayFrame } from '../../games/displayFrame'
import { isPoseUsable, requiredPoseIndices } from '../../services/pose/poseQuality'
import { mirrorPoint } from '../../utils/coordinate'
import { clamp } from '../../utils/math'
import type { Point2D, PoseLandmark } from '../../types/pose'
import { assessmentRules, reachTargets, trunkDirections, type AssessmentPlan, type AssessmentTaskId, type TrunkResult } from './assessmentProtocol'

const reachArea = { left: .2, right: .8, top: .2, bottom: .8 }
const lateralDistance = .24
const center: Point2D = { x: .5, y: .54 }

type TrunkStep = 'waiting' | 'move' | 'target-hold' | 'return' | 'center-hold' | 'completed'

export class AssessmentTask {
  readonly gameId: 'rabbit-fruit' | 'penguin-delivery'
  private readonly required: number[]
  readonly slotMs: number
  readonly totalTargets: number
  private readonly sequence
  private readonly wristRange
  private frames: DisplayFrame[] = []
  private baseline: TorsoBaseline | null = null
  private width = 0
  private lastFrame: number | null = null
  private holdStart: number | null = null
  private sum = 0
  private samples = 0
  private maximum = 0
  private reachedSlot = false
  private trunkStep: TrunkStep = 'waiting'
  elapsedMs = 0
  hits = 0
  demonstrating = false
  paused = false
  lost = false
  cursor = center

  constructor(readonly task: AssessmentTaskId, readonly plan: AssessmentPlan) {
    this.gameId = task === 'reach' ? 'rabbit-fruit' : 'penguin-delivery'
    this.required = requiredPoseIndices(this.gameId, plan.side)
    this.sequence = trunkDirections(plan)
    this.totalTargets = task === 'reach' ? reachTargets.length : this.sequence.length
    this.slotMs = task === 'reach' ? assessmentRules.reachSlotMs : assessmentRules.trunkSlotMs
    this.wristRange = { left: plan.side === 'left' ? -plan.reachRange : 0, right: plan.side === 'right' ? plan.reachRange : 0,
      top: -plan.reachRange, bottom: plan.reachRange }
  }
  get ready() { return this.width > 0 }
  get durationMs() { return this.totalTargets * this.slotMs }
  get finished() { return this.elapsedMs >= this.durationMs }
  get complete() { return this.task === 'reach' ? this.finished : this.trunkStep === 'completed' }
  get timedOut() { return this.finished && !this.complete }
  get returns() { return this.task === 'trunk' ? this.hits : 0 }
  get index() {
    const round = this.task === 'trunk' ? this.hits : Math.floor(this.elapsedMs / this.slotMs)
    return Math.min(this.totalTargets - 1, round)
  }
  get direction() { return this.sequence[this.index] }
  get sideTarget(): Point2D { return { x: .5 + (this.direction === 'left' ? -lateralDistance : lateralDistance), y: center.y } }
  get returning() { return this.trunkStep === 'return' || this.trunkStep === 'center-hold' }
  get radius() {
    if (this.task === 'reach') return assessmentRules.reachRadius
    return this.returning ? assessmentRules.centerRadius : assessmentRules.trunkRadius
  }
  get target(): Point2D | null {
    if (this.finished) return null
    if (this.task === 'reach') return this.reachedSlot ? null : reachTargets[this.index]
    if (this.returning) return center
    return this.complete ? null : this.sideTarget
  }
  get instruction() {
    if (this.demonstrating) return '正在播放动作示范。'
    if (this.paused) return '已暂停。准备好后再继续。'
    if (this.lost) return '关键点暂不可用，位置、计时和计分已暂停。'
    if (!this.ready) return '保持舒适坐姿，等待基线校准。'
    if (this.returning) return '慢慢回到中央区域。'
    if (this.task === 'trunk' && this.complete) return '所有回合已完成。请放松，保持舒适坐姿。'
    if (this.reachedSlot) return '本次已完成，可以短暂休息。'
    if (this.task === 'reach') return '用所选手腕触及目标，轻轻停一下。'
    const direction = this.target!.x < this.cursor.x ? '左' : '右'
    return Math.abs(this.target!.x - this.cursor.x) <= this.radius ? '在目标区域轻轻停一下。' : `跟着箭头，轻轻向${direction}移动。`
  }
  private resetInput() {
    this.lastFrame = null
    this.holdStart = null
    this.frames = []
    if (this.trunkStep === 'target-hold') this.trunkStep = 'move'
    if (this.trunkStep === 'center-hold') this.trunkStep = 'return'
  }
  togglePause() { this.paused = !this.paused; this.resetInput() }
  setDemonstrating(active: boolean) {
    this.demonstrating = active
    this.resetInput()
  }
  checkStale(now: number) {
    if (this.lastFrame !== null && now - this.lastFrame > maxFrameGapMs) this.unavailable()
  }
  private unavailable() { this.lost = true; this.resetInput() }

  accept(points: PoseLandmark[], time: number) {
    if (this.paused || this.demonstrating || this.finished || !Number.isFinite(time) || (this.lastFrame !== null && time <= this.lastFrame)) return
    this.checkStale(time)
    if (!isPoseUsable(points, this.required)) { this.unavailable(); return }
    const dt = this.lastFrame === null ? 0 : time - this.lastFrame
    this.lastFrame = time
    this.lost = false
    const frame = cameraToDisplayFrame(points, time)
    if (!this.ready) {
      this.frames.push(frame)
      while (this.frames.length > 1 && time - this.frames[1].timestamp >= 2000) this.frames.shift()
      if (this.task === 'reach') this.width = calibrateReachBaseline(this.frames, this.plan.side) ?? 0
      else {
        this.baseline = calibrateTorsoBaseline(this.frames)
        this.width = this.baseline?.shoulderWidth ?? 0
      }
      if (this.ready) {
        this.frames = []
        if (this.task === 'trunk') this.trunkStep = 'move'
      }
      return
    }
    const p = frame.displayLandmarks
    let ratio: number | null
    if (this.task === 'reach') {
      const offset = this.plan.side === 'left' ? 0 : 1
      const cursor = mapWristToReachArea(p[15 + offset], p[11 + offset], this.width, reachArea, this.wristRange)
      if (cursor) this.cursor = cursor
      ratio = calculateReachRatio(p, this.plan.side, this.width)
    } else {
      const shift = calculateTorsoCenterShift(p[11], p[12], p[23], p[24], this.baseline)
      if (shift === null) { this.unavailable(); return }
      ratio = Math.abs(shift)
      this.cursor = { x: clamp(.5 + shift / this.plan.trunkRange * lateralDistance, .06, .94), y: center.y }
    }
    if (ratio === null) { this.unavailable(); return }
    const previousIndex = this.index
    const targetBeforeFrame = this.target
    this.elapsedMs = Math.min(this.durationMs, this.elapsedMs + dt)
    this.sum += ratio
    this.samples++
    this.maximum = Math.max(ratio, this.maximum)
    if (this.task === 'reach' && this.index !== previousIndex) {
      this.holdStart = null
      this.reachedSlot = false
    }
    const target = this.finished ? targetBeforeFrame : this.target
    if (!target || !checkFruitTargetHit(this.cursor, target, this.radius)) {
      this.holdStart = null
      if (this.trunkStep === 'target-hold') this.trunkStep = 'move'
      if (this.trunkStep === 'center-hold') this.trunkStep = 'return'
      return
    }
    if (this.trunkStep === 'move') this.trunkStep = 'target-hold'
    if (this.trunkStep === 'return') this.trunkStep = 'center-hold'
    this.holdStart ??= this.elapsedMs
    if (this.elapsedMs - this.holdStart < assessmentRules.dwellMs) return
    this.holdStart = null
    if (this.task === 'trunk') {
      if (this.trunkStep === 'target-hold') this.trunkStep = 'return'
      else if (this.trunkStep === 'center-hold') {
        this.hits++
        this.trunkStep = this.hits === this.totalTargets ? 'completed' : 'move'
      }
      return
    }
    this.hits++
    this.reachedSlot = true
  }

  reachResult() { return { ...this.counts(), averageReachRatio: this.sum / this.samples } }
  trunkResult(): TrunkResult {
    return { ...this.counts(), averageShiftRatio: this.sum / this.samples, maxShiftRatio: this.maximum,
      returnedToCenterCount: this.returns, outcome: this.timedOut ? 'timed-out' : 'completed' }
  }
  private counts() {
    if (!this.finished) throw new Error('评估采集尚未结束')
    return { totalTargets: this.totalTargets, hitTargets: this.hits, completionRate: this.hits / this.totalTargets, durationSeconds: this.durationMs / 1000 }
  }

  /** Pointer input is used only in the labeled simulation mode. */
  simulatedPose(pointer: Point2D) {
    const pose = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: 1 }))
    const point = this.ready ? pointer : center
    const shift = this.task === 'trunk' ? (point.x - .5) / lateralDistance * this.plan.trunkRange * .2 : 0
    for (const index of [11, 12, 23, 24]) {
      pose[index].x = (index % 2 ? .4 : .6) + shift
      pose[index].y = index < 20 ? .45 : .72
    }
    const side = this.plan.side === 'left' ? 0 : 1
    const range = this.wristRange
    pose[15 + side].x = pose[11 + side].x + .2 * (range.left + (point.x - reachArea.left) / (reachArea.right - reachArea.left) * (range.right - range.left))
    pose[15 + side].y = .45 + .2 * (range.top + (point.y - reachArea.top) / (reachArea.bottom - reachArea.top) * (range.bottom - range.top))
    return pose.map(p => ({ ...p, ...mirrorPoint(p) }))
  }
}
