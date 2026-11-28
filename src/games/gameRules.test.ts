import { describe, expect, it } from 'vitest'
import type { PoseLandmark } from '../types/pose'
import { calculateReachRatio, checkTargetHit, createNextTarget, updateStarReachState, type StarReachState } from './starReach/starReachRules'
import { calculateBoatPosition, calculateTrunkShift, calculateTrunkShiftFromPose, calibrateNeutralPosition, checkBoatTargetHit } from './boatBalance/boatBalanceRules'

function pose(): PoseLandmark[] {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }))
  landmarks[11] = { x: 0.4, y: 0.4, visibility: 0.9 }
  landmarks[12] = { x: 0.6, y: 0.4, visibility: 0.9 }
  landmarks[15] = { x: 0.7, y: 0.3, visibility: 0.9 }
  landmarks[16] = { x: 0.3, y: 0.3, visibility: 0.9 }
  return landmarks
}
function initial(): StarReachState {
  return { target: { x: 0.3, y: 0.3 }, hits: 0, holdStartedAt: null, lastTimestamp: null, cooldownUntil: 0 }
}

describe('star collection rules', () => {
  it('uses the strict target radius and moves a collected target', () => {
    expect(checkTargetHit({ x: 0.1, y: 0 }, { x: 0, y: 0 }, 0.1)).toBe(false)
    expect(checkTargetHit({ x: 0, y: 0 }, { x: 0, y: 0 }, 0.1)).toBe(true)
    expect(createNextTarget({ x: 0.3, y: 0.3 }, () => 0)).not.toEqual({ x: 0.3, y: 0.3 })
  })
  it('requires continuous dwell and applies cooldown after exactly one hit', () => {
    let state = initial()
    for (const time of [0, 100, 200]) {
      state = updateStarReachState(state, pose(), time)
      expect(state.hits).toBe(0)
    }
    state = updateStarReachState(state, pose(), 300, 'left', undefined, () => 0)
    expect(state.hits).toBe(1)
    expect(state.cooldownUntil).toBe(950)
    const held = pose()
    held[15] = { ...held[15], x: 1 - state.target.x, y: state.target.y }
    for (const time of [400, 500, 600, 700, 800, 900]) state = updateStarReachState(state, held, time)
    expect(state.hits).toBe(1)
    for (const time of [1000, 1100, 1200, 1300]) state = updateStarReachState(state, held, time)
    expect(state.hits).toBe(2)
  })
  it('does not bridge a missing pose, target departure or frame gap', () => {
    let state = updateStarReachState(initial(), pose(), 0)
    state = updateStarReachState(state, [], 100)
    state = updateStarReachState(state, pose(), 200)
    expect(updateStarReachState(state, pose(), 300).hits).toBe(0)
    const outside = pose()
    outside[15].x = 0.1
    state = updateStarReachState(state, outside, 350)
    expect(state.holdStartedAt).toBeNull()
    state = updateStarReachState(state, pose(), 400)
    expect(updateStarReachState(state, pose(), 1000).hits).toBe(0)
    expect(updateStarReachState(state, pose(), 399).holdStartedAt).toBeNull()
  })
  it('blocks low confidence, invalid timestamps and degenerate reach ratios', () => {
    const points = pose()
    points[15].visibility = 0.1
    expect(updateStarReachState(initial(), points, 100).holdStartedAt).toBeNull()
    expect(updateStarReachState(initial(), pose(), NaN).hits).toBe(0)
    expect(calculateReachRatio(points)).toBeNull()
    points[15].visibility = 0.9
    expect(calculateReachRatio(points)).toBeCloseTo(Math.hypot(0.3, 0.1) / 0.2)
    points[12] = { ...points[11] }
    expect(calculateReachRatio(points)).toBeNull()
  })
  it('uses the selected arm with the same mirrored display convention', () => {
    const state = { ...initial(), target: { x: 0.7, y: 0.3 } }
    expect(updateStarReachState(state, pose(), 0, 'right').holdStartedAt).toBe(0)
    expect(updateStarReachState(state, pose(), 0, 'left').holdStartedAt).toBeNull()
  })
})

describe('boat balance rules', () => {
  it('normalizes trunk shift and rejects missing or zero-width shoulders', () => {
    const points = pose()
    points[11].x += 0.1
    points[12].x += 0.1
    expect(calculateTrunkShiftFromPose(points)).toBeCloseTo(0.5)
    points[23].visibility = 0.1
    expect(calculateTrunkShiftFromPose(points)).toBeNull()
    expect(calculateTrunkShift(points[11], points[11], points[23], points[24])).toBeNull()
  })
  it('requires two continuous seconds of valid calibration', () => {
    const samples = Array.from({ length: 21 }, (_, i) => ({ timestamp: i * 100, shift: 0.15 }))
    expect(calibrateNeutralPosition(samples)).toBeCloseTo(0.15)
    expect(calibrateNeutralPosition(samples.slice(1))).toBeNull()
    expect(calibrateNeutralPosition([{ timestamp: 0, shift: 0.15 }, { timestamp: 2000, shift: 0.15 }])).toBeNull()
    expect(calibrateNeutralPosition([...samples, { timestamp: 2100, shift: null }])).toBeNull()
  })
  it('subtracts neutral, mirrors direction once and clamps the boat position', () => {
    expect(calculateBoatPosition(0.3, 0.1)).toBeCloseTo(-0.4)
    expect(calculateBoatPosition(-0.1, 0.1)).toBeCloseTo(0.4)
    expect(calculateBoatPosition(2, 0)).toBe(-1)
    expect(calculateBoatPosition(0.1, 0.1)).toBe(0)
    expect(calculateBoatPosition(null, 0)).toBeNull()
    expect(calculateBoatPosition(0, null)).toBeNull()
  })
  it('does not hit on missing or non-finite input', () => {
    expect(checkBoatTargetHit(null, 0)).toBe(false)
    expect(checkBoatTargetHit(NaN, 0)).toBe(false)
    expect(checkBoatTargetHit(0.5, 0.52)).toBe(true)
    expect(checkBoatTargetHit(-0.5, 0.5)).toBe(false)
  })
  it('preserves trunk ratio when camera distance scales every body point', () => {
    const points = pose()
    points[11].x += 0.1
    points[12].x += 0.1
    const scaled = points.map(point => ({ ...point, x: point.x * 0.5 + 0.1, y: point.y * 0.5 + 0.1 }))
    expect(calculateTrunkShiftFromPose(scaled)).toBeCloseTo(calculateTrunkShiftFromPose(points)!)
  })
})
