import { clamp } from '../../utils/math'

export interface PenguinMotionOptions {
  deadZone: number
  smoothingMs: number
  maxSpeed: number
  maxAcceleration: number
  maxDeceleration: number
}

export const penguinTuning = {
  gain: 1.4, lowGain: 1.2, highGain: 1.6,
  nearDistance: 0.2464, mediumDistance: 0.264, targetRadius: 0.056, homeRadius: 0.063,
  approachScale: 1.8,
  dwellMs: 450,
  motion: { deadZone: 0.035, smoothingMs: 450, maxSpeed: 18 / 640, maxAcceleration: 30 / 640, maxDeceleration: 45 / 640 },
} as const

export interface PenguinMotion {
  rawShift: number
  deadZoneShift: number
  targetPosition: number
  filteredPosition: number
  velocity: number
  slowing: boolean
}

export function stillPenguin(position: number): PenguinMotion {
  return { rawShift: 0, deadZoneShift: 0, targetPosition: position, filteredPosition: position, velocity: 0, slowing: false }
}

const velocityResponseSeconds = 0.16

/** Integrate in seconds, with short steps to keep the velocity ramp consistent across frame rates. */
export function followPenguin(position: number, motion: PenguinMotion, elapsedMs: number,
  options: PenguinMotionOptions, range: { min: number; max: number },
  destination?: { x: number; radius: number }) {
  const steps = Math.max(1, Math.ceil(elapsedMs / (1000 / 120)))
  const seconds = elapsedMs / (1000 * steps)
  const alpha = -Math.expm1(-elapsedMs / (steps * options.smoothingMs))
  let { filteredPosition, velocity } = motion
  let slowing = false
  for (let step = 0; step < steps; step++) {
    filteredPosition += alpha * (motion.targetPosition - filteredPosition)
    const approach = destination ? Math.abs(position - destination.x) / (destination.radius * penguinTuning.approachScale) : 1
    slowing = approach < 1
    const speedLimit = options.maxSpeed * (0.3 + 0.7 * Math.min(1, approach))
    const desiredVelocity = clamp((filteredPosition - position) / velocityResponseSeconds, -speedLimit, speedLimit)
    const braking = velocity !== 0 && (Math.sign(velocity) !== Math.sign(desiredVelocity) || Math.abs(desiredVelocity) < Math.abs(velocity))
    const velocityStep = (braking ? options.maxDeceleration : options.maxAcceleration) * seconds
    const proposedVelocity = velocity + clamp(desiredVelocity - velocity, -velocityStep, velocityStep)
    const nextVelocity = velocity * proposedVelocity < 0 ? 0 : proposedVelocity
    const next = position + (velocity + nextVelocity) * 0.5 * seconds
    position = clamp(next, range.min, range.max)
    velocity = position === next ? nextVelocity : 0
  }
  return { position, motion: { ...motion, filteredPosition, velocity, slowing } }
}
