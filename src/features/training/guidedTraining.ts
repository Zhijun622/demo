import { cameraToDisplayFrame, maxFrameGapMs, type DisplayFrame } from '../../games/displayFrame'
import { calibrateReachBaseline, calculateReachRatio, createRabbitState, updateRabbitFruitState, type RabbitOptions } from '../../games/rabbitFruit/rabbitFruitRules'
import { calibrateTorsoBaseline, calculateTorsoCenterShift, createPenguinDeliveryState, penguinDestination, penguinGuidanceDirection, suspendPenguinInput, updatePenguinDeliveryState, type PenguinOptions, type TorsoBaseline } from '../../games/penguinDelivery/penguinDeliveryRules'
import { penguinTuning, type PenguinMotionOptions } from '../../games/penguinDelivery/penguinMotion'
import { isPoseUsable, requiredPoseIndices } from '../../services/pose/poseQuality'
import { mirrorPoint } from '../../utils/coordinate'
import type { ArmSide, Point2D, PoseLandmark } from '../../types/pose'
import type { GameId, TrainingSession } from '../../types/training'
import { gameCues, type GameCue } from './gameCues'

export interface Settings {
  side: ArmSide
  direction: 'left' | 'right' | 'both'
  rounds: number
  extent: number
  distance: number
  sensitivity: number
  penguinMotion: PenguinMotionOptions
  penguinDwell: number
  radius: number
  dwell: number
  exampleSeconds: number
}
export const initialSettings: Settings = { side: 'left', direction: 'right', rounds: 3, extent: 0.55,
  distance: penguinTuning.mediumDistance, sensitivity: penguinTuning.gain, penguinMotion: penguinTuning.motion,
  penguinDwell: penguinTuning.dwellMs, radius: 0.08, dwell: 350, exampleSeconds: 3.6 }
export class GuidedTraining {
  readonly rabbitOptions: RabbitOptions
  readonly penguinOptions: PenguinOptions
  rabbit: ReturnType<typeof createRabbitState>
  penguin: ReturnType<typeof createPenguinDeliveryState>
  baseline: TorsoBaseline | null = null
  width = 0
  phase: 'calibration' | 'example' | 'play' | 'complete' = 'calibration'
  paused = false
  lost = false
  elapsed = 0
  exampleTime = 0
  playTime = 0
  pauses = 0
  interruptions = 0
  private exampleKind: 'full' | 'return' = 'full'
  private frames: DisplayFrame[] = []
  private last: number | null = null
  private tracked = false
  private sum = 0
  private count = 0
  private max = 0
  private nextRoundAt = 0
  private celebration = 0
  private lastRewardFrame: number | null = null
  private pendingFruit = false
  private pendingDelivery: 'TARGET_REACHED' | 'ROUND_COMPLETE' | null = null

  constructor(readonly id: GameId, readonly settings: Settings, private readonly cueReady: (cue: GameCue) => boolean = () => true) {
    const { side, extent, radius, direction, distance, sensitivity, dwell } = settings
    this.rabbitOptions = { area: { left: 0.15, right: 0.85, top: 0.17, bottom: 0.70 },
      wristRange: { left: side === 'left' ? -extent : 0, right: side === 'left' ? 0 : extent, top: -extent, bottom: extent },
      radius, dwellMs: dwell, cooldownMs: 850 }
    this.penguinOptions = { directions: direction === 'both' ? ['right', 'left'] : [direction],
      allowedRange: { min: 0.08, max: 0.92 }, sensitivity, motion: settings.penguinMotion, targetDistance: distance,
      targetRadius: penguinTuning.targetRadius, centerRadius: penguinTuning.homeRadius, dwellMs: settings.penguinDwell, returnDwellMs: dwell }
    this.rabbit = createRabbitState(this.rabbitOptions)
    this.penguin = createPenguinDeliveryState(this.penguinOptions)
  }

  get isRabbit() { return this.id === 'rabbit-fruit' }
  get hits() { return this.isRabbit ? this.rabbit.hits : this.penguin.targetsReached }
  get recordedHits() { return this.hits + Number(this.pendingFruit || this.pendingDelivery === 'TARGET_REACHED') }
  get rounds() { return this.isRabbit ? this.rabbit.hits : this.penguin.rounds }
  get returning() { return ['TARGET_REACHED', 'RETURN_TO_CENTER'].includes(this.penguin.phase) }
  get debug() {
    if (!import.meta.env.DEV || this.isRabbit || !this.baseline) return ''
    const { rawShift, deadZoneShift, targetPosition, filteredPosition, velocity } = this.penguin.motion
    return [rawShift, deadZoneShift, this.penguinOptions.sensitivity, targetPosition, filteredPosition,
      this.penguin.position, velocity, this.penguinOptions.motion.maxSpeed, Math.abs(this.goalX - this.penguin.position)]
      .map(value => value.toFixed(3)).join(' / ') + (this.penguin.motion.slowing ? ' · 减速' : ' · 常速')
  }
  get exampleProgress() {
    const duration = this.settings.exampleSeconds * (this.exampleKind === 'return' ? 500 : 1000)
    return Math.min(1, this.exampleTime / duration)
  }
  get exampleReturning() { return this.exampleKind === 'return' || this.exampleProgress > 0.5 }
  get returnExampleOnly() { return this.phase === 'example' && this.exampleKind === 'return' }
  get goalX() { return 0.5 + (this.penguin.direction === 'left' ? -1 : 1) * this.settings.distance }
  get penguinGuidance() {
    const destination = penguinDestination(this.penguin.phase, this.penguin.direction, this.penguinOptions)
    return { ...destination, direction: penguinGuidanceDirection(this.penguin.position, destination) }
  }
  get feedback() {
    const cue = this.cue
    if (cue !== 'approach-star' && (cue !== 'return-home' || this.isRabbit)) return gameCues[cue]
    const { direction, star } = this.penguinGuidance
    if (direction === 'hold') return star ? '在星星附近轻轻停一下。' : '到小窝了，轻轻停一下。'
    const side = direction === 'left' ? '左' : '右'
    return star ? `轻轻向${side}调整，靠近星星。` : `慢慢向${side}，回到小窝。`
  }
  get cue(): GameCue {
    if (this.paused) return 'rest'
    if (this.lost) return this.isRabbit ? 'show-hand' : 'show-torso'
    if (this.phase === 'calibration') return 'calibrate'
    if (this.phase === 'example') {
      if (this.isRabbit) return 'demo-fruit'
      if (this.exampleReturning) return 'demo-home'
      return this.penguin.direction === 'left' ? 'demo-left' : 'demo-right'
    }
    if (this.isRabbit) {
      if (this.rabbit.phase === 'REWARD') return 'fruit-reward'
      if (this.rabbit.needsExit) return 'leave-fruit'
      return this.pendingFruit || this.rabbit.holdStart !== null ? 'hold-fruit' : 'reach-fruit'
    }
    if (this.penguin.phase === 'ROUND_COMPLETE') return 'star-reward'
    if (this.returning || this.penguin.phase === 'CENTER_READY') return 'return-home'
    return 'approach-star'
  }
  private breakHold() {
    this.frames = []
    this.rabbit.holdStart = null
    if (!this.isRabbit) this.penguin = suspendPenguinInput(this.penguin)
    this.last = null
  }
  pause() {
    if (!this.paused) { this.paused = true; this.pauses++; this.lastRewardFrame = null; this.breakHold() }
  }
  resume() { this.paused = false }
  get canRepeat() { return this.phase !== 'calibration' && this.rounds < this.settings.rounds && !this.paused }
  repeat() {
    if (!this.canRepeat) return
    this.beginExample(this.returning ? 'return' : 'full')
  }
  private beginExample(kind: 'full' | 'return') {
    this.exampleKind = kind
    this.phase = 'example'
    this.exampleTime = 0
    this.breakHold()
  }
  unavailable() {
    if (this.paused || this.rounds >= this.settings.rounds) return
    if (this.tracked && !this.lost) this.interruptions++
    this.lost = true
    this.breakHold()
  }
  accept(points: PoseLandmark[], time: number) {
    if (this.paused || this.rounds >= this.settings.rounds || !Number.isFinite(time) || (this.last !== null && time <= this.last)) return
    if (this.last !== null && time - this.last > maxFrameGapMs) this.unavailable()
    if (!isPoseUsable(points, requiredPoseIndices(this.id, this.settings.side))) { this.unavailable(); return }
    const dt = this.last === null ? 0 : time - this.last
    this.last = time
    this.lost = false
    this.tracked = true
    const frame = cameraToDisplayFrame(points, time)
    if (this.phase === 'calibration') {
      this.frames.push(frame)
      while (this.frames.length > 1 && time - this.frames[1].timestamp >= 2000) this.frames.shift()
      if (this.isRabbit) this.width = calibrateReachBaseline(this.frames, this.settings.side) ?? 0
      else {
        this.baseline = calibrateTorsoBaseline(this.frames)
        this.width = this.baseline?.shoulderWidth ?? 0
      }
      if (this.width && this.cueReady(this.cue)) { this.phase = 'example'; this.frames = [] }
      return
    }
    if (this.phase === 'example') {
      const ready = this.cueReady(this.cue)
      const duration = this.settings.exampleSeconds * (this.exampleKind === 'return' ? 500 : 1000)
      // Keep the outward and return demonstrations on opposite sides of the midpoint.
      const boundary = !this.isRabbit && !this.exampleReturning ? duration / 2 : duration
      this.exampleTime = Math.min(this.exampleTime + dt, ready ? duration : boundary)
      if (this.exampleProgress >= 1 && ready) this.phase = 'play'
      return
    }
    this.elapsed += dt
    this.playTime += dt
    // Use active time so pauses, demonstrations and tracking gaps cannot finish a hold or reward.
    frame.timestamp = this.playTime
    const p = frame.displayLandmarks
    let metric: number | null
    if (this.isRabbit) {
      const next = updateRabbitFruitState(this.rabbit, frame, this.settings.side, this.width, this.rabbitOptions, true)
      if (next.hits > this.rabbit.hits) this.pendingFruit = true
      const advances = (next.phase !== this.rabbit.phase && this.rabbit.phase !== 'DEMONSTRATION') ||
        (this.rabbit.needsExit && !next.needsExit)
      const ready = this.cueReady(this.cue)
      if (this.pendingFruit && ready) {
        this.rabbit = { ...next, phase: 'REWARD', hits: this.rabbit.hits + 1, holdStart: null,
          cooldownUntil: this.playTime + this.rabbitOptions.cooldownMs }
        this.pendingFruit = false
      } else if (this.pendingFruit || (advances && !ready)) {
        this.rabbit = { ...this.rabbit, cursor: next.cursor, usable: next.usable, lastTime: next.lastTime }
      } else this.rabbit = next
      metric = calculateReachRatio(p, this.settings.side, this.width)
    } else {
      if (this.penguin.phase === 'ROUND_COMPLETE' && this.playTime < this.nextRoundAt) return
      const previousRounds = this.penguin.rounds
      const previousHits = this.penguin.targetsReached
      const next = updatePenguinDeliveryState(this.penguin, frame, this.baseline, this.penguinOptions)
      if (next.targetsReached > previousHits) this.pendingDelivery = 'TARGET_REACHED'
      if (next.rounds > previousRounds) this.pendingDelivery = 'ROUND_COMPLETE'
      const advances = next.phase !== this.penguin.phase && this.penguin.phase !== 'TARGET_REACHED'
      const ready = this.cueReady(this.cue)
      if (this.pendingDelivery && ready) {
        this.penguin = { ...next, phase: this.pendingDelivery, holdStartedAt: null,
          targetsReached: previousHits + Number(this.pendingDelivery === 'TARGET_REACHED'),
          rounds: previousRounds + Number(this.pendingDelivery === 'ROUND_COMPLETE') }
        this.pendingDelivery = null
      } else if (this.pendingDelivery || (advances && !ready)) {
        this.penguin = { ...this.penguin, position: next.position, motion: next.motion,
          status: next.status, lastTimestamp: next.lastTimestamp }
      } else this.penguin = next
      if (this.penguin.targetsReached > previousHits) this.beginExample('return')
      if (this.penguin.rounds > previousRounds) this.nextRoundAt = this.playTime + 650
      const shift = calculateTorsoCenterShift(p[11], p[12], p[23], p[24], this.baseline)!
      metric = Math.abs(shift)
    }
    if (metric !== null) { this.sum += metric; this.count++; this.max = Math.max(this.max, metric) }
  }
  /** A completed round can finish its animation even if the player puts their arm down. */
  advanceReward(time: number) {
    if (this.paused || this.phase !== 'play' || this.rounds < this.settings.rounds) return
    const dt = this.lastRewardFrame === null ? 0 : Math.max(0, time - this.lastRewardFrame)
    this.lastRewardFrame = time
    this.celebration += dt
    this.playTime += dt
    if (this.celebration >= 850 && this.cueReady(this.cue)) this.phase = 'complete'
  }
  metrics(): TrainingSession['metrics'] {
    const counts = { pauseCount: this.pauses, interruptionCount: this.interruptions }
    if (this.isRabbit) return { ...counts, selectedArm: this.settings.side, ...(this.count ? { averageReachRatio: this.sum / this.count } : {}) }
    return { ...counts, movementDirection: this.settings.direction,
      returnedToCenterCount: this.penguin.rounds + Number(this.pendingDelivery === 'ROUND_COMPLETE'),
      ...(this.count ? { averageShiftRatio: this.sum / this.count, maxShiftRatio: this.max } : {}) }
  }

  // Explicit demo input follows the pointer through the same camera-to-display and rule path.
  simulatedPose(pointer: Point2D): PoseLandmark[] {
    const neutral = this.phase === 'calibration'
    const x = neutral ? 0.5 : pointer.x
    const offset = x - 0.5
    const shift = this.isRabbit || neutral ? 0 : 0.2 * (offset / penguinTuning.gain + Math.sign(offset) * penguinTuning.motion.deadZone)
    const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }))
    for (const index of [11, 12, 23, 24]) {
      points[index].x = (index % 2 ? 0.4 : 0.6) + shift
      points[index].y = index < 20 ? 0.45 : 0.72
    }
    const side = this.settings.side === 'left' ? 0 : 1
    const { area, wristRange } = this.rabbitOptions
    points[15 + side].x = points[11 + side].x + 0.2 * (wristRange.left + (x - area.left) / (area.right - area.left) * (wristRange.right - wristRange.left))
    points[15 + side].y = 0.45 + 0.2 * (wristRange.top + ((neutral ? 0.5 : pointer.y) - area.top) / (area.bottom - area.top) * (wristRange.bottom - wristRange.top))
    return points.map(p => ({ ...p, ...mirrorPoint(p) }))
  }
}
