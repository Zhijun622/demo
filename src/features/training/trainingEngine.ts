import type { ArmSide, Point2D, PoseLandmark } from '../../types/pose'
import type { LegacyGameId } from '../../types/training'
import { requiredPoseIndices, isPoseUsable } from '../../services/pose/poseQuality'
import { mirrorPoint } from '../../utils/coordinate'
import { calculateReachRatio, createNextTarget, starReachDefaults, updateStarReachState, type StarReachState } from '../../games/starReach/starReachRules'
import { calculateBoatPosition, calculateTrunkShiftFromPose, calibrateNeutralPosition, checkBoatTargetHit } from '../../games/boatBalance/boatBalanceRules'

export class TrainingEngine {
  phase: 'calibrating' | 'running' | 'paused' | 'finished' = 'calibrating'
  resumePhase: 'calibrating' | 'running' = 'calibrating'
  elapsedMs = 0
  feedback = '请保持自然姿势，校准约 2 秒。'
  star: StarReachState = { target: createNextTarget(), hits: 0, holdStartedAt: null, lastTimestamp: null, cooldownUntil: 0 }
  cursor: Point2D | null = null
  boat: number | null = null
  boatTarget = -0.35
  hits = 0
  totalTargets = 0
  holdSeconds = 0
  directionChanges = 0
  private lastDirection = 0
  private samples: { timestamp: number; shift: number | null }[] = []
  private neutral: number | null = null
  private lastFrame: number | null = null
  private lastTick: number | null = null
  private boatHold: number | null = null
  private cooldownUntil = 0
  private metricSum = 0
  private metricCount = 0
  private maxShift = 0

  constructor(readonly gameId: LegacyGameId, readonly side: ArmSide, readonly durationSeconds = 60, readonly radius = 0.08) {}

  interrupt() {
    this.star = { ...this.star, holdStartedAt: null }
    this.boatHold = null
    this.cursor = null
    this.boat = null
    this.samples = []
    this.lastTick = null
  }

  pause() {
    if (this.phase === 'finished' || this.phase === 'paused') return
    this.resumePhase = this.phase
    this.phase = 'paused'
    this.interrupt()
    this.feedback = '已暂停，计时和计分已停止。'
  }

  resume() {
    if (this.phase !== 'paused') return
    this.phase = this.resumePhase
    this.feedback = this.phase === 'calibrating' ? '请重新保持自然姿势，校准约 2 秒。' : '慢慢来，继续靠近目标。'
  }

  finish() { this.phase = 'finished'; this.interrupt() }

  tick(now: number, landmarks: PoseLandmark[], poseTimestamp: number) {
    if (this.phase === 'paused' || this.phase === 'finished') return
    const dt = this.lastTick === null ? 0 : Math.min(150, Math.max(0, now - this.lastTick))
    this.lastTick = now
    if (now - poseTimestamp > 150 || !isPoseUsable(landmarks, requiredPoseIndices(this.gameId, this.side))) {
      this.interrupt()
      this.feedback = '识别不稳定，请保持所需部位在画面内。计时与动作判定已暂停。'
      return
    }
    if (this.phase === 'running') {
      this.elapsedMs = Math.min(this.durationSeconds * 1000, this.elapsedMs + dt)
      if (this.elapsedMs >= this.durationSeconds * 1000) { this.finish(); return }
    }
    if (poseTimestamp === this.lastFrame) return
    const frameGap = this.lastFrame === null ? 0 : poseTimestamp - this.lastFrame
    this.lastFrame = poseTimestamp
    const shift = calculateTrunkShiftFromPose(landmarks)
    const ratio = calculateReachRatio(landmarks, this.side)
    if ((this.gameId === 'boat-balance' && shift === null) || (this.gameId === 'star-reach' && ratio === null)) {
      this.interrupt(); this.feedback = '请调整位置，让双肩清晰可见。'; return
    }
    if (this.phase === 'calibrating') {
      if (frameGap > 150) this.samples = []
      this.samples.push({ timestamp: poseTimestamp, shift: this.gameId === 'boat-balance' ? shift : 0 })
      const neutral = calibrateNeutralPosition(this.samples)
      if (neutral !== null) {
        this.neutral = neutral
        this.phase = 'running'
        this.totalTargets = 1
        this.feedback = '校准完成，慢慢靠近目标。'
      }
      return
    }
    if (this.gameId === 'star-reach') {
      this.cursor = mirrorPoint(landmarks[this.side === 'left' ? 15 : 16])
      this.star = updateStarReachState(this.star, landmarks, poseTimestamp, this.side, { ...starReachDefaults, radius: this.radius })
      if (this.star.hits > this.hits) this.reward(this.star.hits)
      else if (poseTimestamp > this.star.cooldownUntil + 800) this.feedback = '再向星星靠近一点，并保持一小会儿。'
      this.metricSum += ratio!
    } else {
      this.boat = calculateBoatPosition(shift, this.neutral)
      const displacement = Math.abs(shift! - this.neutral!)
      this.metricSum += displacement
      this.maxShift = Math.max(this.maxShift, displacement)
      const direction = this.boat! > 0.1 ? 1 : this.boat! < -0.1 ? -1 : 0
      if (direction && direction !== this.lastDirection) {
        this.directionChanges++
        this.lastDirection = direction
      }
      if (frameGap > 150) this.boatHold = null
      if (poseTimestamp >= this.cooldownUntil && checkBoatTargetHit(this.boat, this.boatTarget, 0.12)) {
        this.holdSeconds += Math.min(frameGap, 150) / 1000
        this.boatHold ??= poseTimestamp
        if (poseTimestamp - this.boatHold >= 300) {
          this.reward(this.hits + 1)
          this.boatTarget = -this.boatTarget
          this.boatHold = null
          this.cooldownUntil = poseTimestamp + 650
        }
      } else this.boatHold = null
    }
    this.metricCount++
    if (poseTimestamp > this.cooldownUntil + 800 && this.gameId === 'boat-balance') this.feedback = this.boatTarget < (this.boat ?? 0) ? '向左一点，慢慢来。' : '向右一点，慢慢来。'
  }

  private reward(hits: number) {
    this.hits = hits
    this.totalTargets++
    this.feedback = '太棒了，收集成功！'
  }

  metrics() {
    if (!this.metricCount) return {}
    const average = this.metricCount ? this.metricSum / this.metricCount : 0
    return this.gameId === 'star-reach' ? { averageReachRatio: average } : {
      averageShiftRatio: average, maxShiftRatio: this.maxShift, directionChanges: this.directionChanges, targetHoldSeconds: this.holdSeconds
    }
  }
}

export function simulatedPose(pointer: Point2D, side: ArmSide): PoseLandmark[] {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }))
  const center = 0.5 - (pointer.x - 0.5) * 0.2
  points[11] = { x: center - 0.1, y: 0.35, visibility: 1 }
  points[12] = { x: center + 0.1, y: 0.35, visibility: 1 }
  points[23] = { x: 0.4, y: 0.7, visibility: 1 }
  points[24] = { x: 0.6, y: 0.7, visibility: 1 }
  points[side === 'left' ? 15 : 16] = { ...mirrorPoint(pointer), visibility: 1 }
  return points
}
