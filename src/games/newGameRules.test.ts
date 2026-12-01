import { describe, expect, it } from 'vitest'
import { cameraToDisplayFrame } from './displayFrame'
import { calibrateReachBaseline, createNextFruitTarget, createRabbitState, mapWristToReachArea, updateRabbitFruitState, type RabbitOptions } from './rabbitFruit/rabbitFruitRules'
import { calibrateTorsoBaseline, calculateTorsoCenterShift, createPenguinDeliveryState, penguinDestination, penguinGuidanceDirection, updatePenguinDeliveryState, type PenguinOptions } from './penguinDelivery/penguinDeliveryRules'
import { penguinTuning } from './penguinDelivery/penguinMotion'

// Raw camera x decreases when a participant moves right in the mirrored preview.
function frame(time: number, displayShift = 0) {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }))
  for (const i of [11, 12, 23, 24]) {
    points[i].x = (i % 2 ? 0.6 : 0.4) - displayShift
    points[i].y = i < 20 ? 0.45 : 0.65
  }
  points[15] = { ...points[11] }
  points[16] = { ...points[12] }
  return cameraToDisplayFrame(points, time)
}

const neutral = () => Array.from({ length: 21 }, (_, i) => frame(i * 100))
const baseline = calibrateTorsoBaseline(neutral())!
const rabbit: RabbitOptions = { area: { left: 0.25, right: 0.75, top: 0.25, bottom: 0.75 },
  wristRange: { left: -0.5, right: 0.5, top: -0.5, bottom: 0.5 }, radius: 0.05, cooldownMs: 400, dwellMs: 200 }
const penguin: PenguinOptions = { directions: ['right'], allowedRange: { min: 0, max: 1 }, sensitivity: penguinTuning.gain,
  motion: penguinTuning.motion, targetDistance: penguinTuning.mediumDistance, targetRadius: penguinTuning.targetRadius,
  centerRadius: 0.03, dwellMs: penguinTuning.dwellMs, returnDwellMs: 350 }

describe('rabbit fruit', () => {
  it('rejects degenerate or reversed mapping ranges at the public mapping interface', () => {
    const hand = { x: 0.6, y: 0.5 }
    const shoulder = { x: 0.5, y: 0.5 }
    for (const right of [rabbit.wristRange.left, -1, NaN]) {
      expect(mapWristToReachArea(hand, shoulder, 0.2, rabbit.area, { ...rabbit.wristRange, right })).toBeNull()
    }
  })
  it('calibrates the selected arm without hips and rejects low selected-wrist confidence', () => {
    const frames = neutral()
    for (const f of frames) f.displayLandmarks.length = 17
    frames[5].displayLandmarks[16].visibility = 0.1
    expect(calibrateReachBaseline(frames, 'left')).toBeCloseTo(0.2)
    expect(calibrateReachBaseline(frames, 'right')).toBeNull()
  })
  it.each(['left', 'right'] as const)('maps the selected %s wrist in both display directions', side => {
    const initial = createRabbitState(rabbit)
    const x = [-0.04, 0, 0.04].map(dx => {
      const input = frame(0)
      input.displayLandmarks[side === 'left' ? 15 : 16].x += dx
      return updateRabbitFruitState(initial, input, side, 0.2, rabbit, true).cursor!.x
    })
    expect(x[0]).toBeCloseTo(0.4)
    expect(x[1]).toBeCloseTo(0.5)
    expect(x[2]).toBeCloseTo(0.6)
  })
  it('keeps the whole fruit within the configured rectangle', () => {
    expect(createNextFruitTarget(rabbit, () => 0)).toEqual({ x: 0.3, y: 0.3 })
    const last = createNextFruitTarget(rabbit, () => 0.999)
    expect(last.x + rabbit.radius).toBeLessThan(rabbit.area.right)
    expect(last.y + rabbit.radius).toBeLessThan(rabbit.area.bottom)
    expect(() => createNextFruitTarget({ ...rabbit, radius: 1 })).toThrow()
  })
  it('requires fresh continuous dwell, retains the cursor on loss, and prevents repeated stationary hits', () => {
    let state = createRabbitState(rabbit, () => 0.5)
    function step(t: number, width = 0.2, visible = true) {
      const f = frame(t)
      if (!visible) f.displayLandmarks[13].visibility = 0.1
      state = updateRabbitFruitState(state, f, 'left', width, rabbit, true, () => 0.5)
    }
    step(0)
    step(100)
    const cursor = state.cursor
    step(200, 0.2, false)
    expect(state).toMatchObject({ hits: 0, usable: false, cursor, holdStart: null })
    step(300, 1e-10)
    expect(state.usable).toBe(false)
    step(400)
    step(650)
    step(750)
    expect(state.hits).toBe(0)
    step(850)
    expect(state).toMatchObject({ hits: 1, phase: 'REWARD' })
    for (let t = 950; t <= 1950; t += 100) step(t)
    expect(state).toMatchObject({ hits: 1, phase: 'REACH', needsExit: true })
  })
})

describe('penguin delivery', () => {
  it.each(['left', 'right'] as const)('directs %s-only overshoots back toward the star and uses a hold zone', direction => {
    const star = penguinDestination('MOVE_TO_TARGET', direction, penguin)
    const side = direction === 'left' ? -1 : 1
    expect(penguinGuidanceDirection(0.5, star)).toBe(direction)
    expect(penguinGuidanceDirection(star.x + side * star.radius / 2, star)).toBe('hold')
    expect(penguinGuidanceDirection(star.x + side * star.radius * 1.2, star)).toBe(direction === 'left' ? 'right' : 'left')
    expect(penguinGuidanceDirection(star.x, penguinDestination('RETURN_TO_CENTER', direction, penguin)))
      .toBe(direction === 'left' ? 'right' : 'left')
  })
  it('rejects a required landmark with an out-of-domain visibility during calibration and tracking', () => {
    const frames = neutral()
    frames[10].displayLandmarks[24].visibility = 1.2
    expect(calibrateTorsoBaseline(frames)).toBeNull()
    expect(updatePenguinDeliveryState(createPenguinDeliveryState(penguin), frames[10], baseline, penguin).status).toBe('POSE_UNAVAILABLE')
  })
  it('calibrates two stable seconds and rejects gaps, sway, missing hips and degenerate widths', () => {
    expect(baseline.centerX).toBeCloseTo(0.5)
    expect(baseline.shoulderWidth).toBeCloseTo(0.2)
    expect(calibrateTorsoBaseline(neutral().slice(1))).toBeNull()
    expect(calibrateTorsoBaseline(neutral().filter(f => f.timestamp !== 100))).toBeNull()
    for (const fault of ['movement', 'loss', 'width']) {
      const frames = neutral()
      const p = frames[10].displayLandmarks
      if (fault === 'movement') p[23].x += 0.05
      if (fault === 'loss') p.length = 23
      if (fault === 'width') p[12].x = p[11].x + 1e-10
      expect(calibrateTorsoBaseline(frames)).toBeNull()
    }
  })
  it.each([-0.05, 0, 0.05])('detects common shoulder and hip translation %s', dx => {
    const f = frame(0, dx)
    const p = f.displayLandmarks
    expect((p[11].x + p[12].x - p[23].x - p[24].x) / 2).toBeCloseTo(0)
    expect(calculateTorsoCenterShift(p[11], p[12], p[23], p[24], baseline)).toBeCloseTo(dx / 0.2)
    const first = updatePenguinDeliveryState(createPenguinDeliveryState(penguin), f, baseline, penguin)
    expect(first.position).toBe(0.5)
    const next = updatePenguinDeliveryState(first, frame(50, dx), baseline, penguin)
    expect(Math.sign(next.position - 0.5)).toBe(Math.sign(dx))
    expect(Math.abs(next.position - 0.5)).toBeLessThan(0.005)
  })
  it.each(['left', 'right'] as const)('requires collection and return for two %s-only rounds', direction => {
    const options = { ...penguin, directions: [direction] }
    let state = createPenguinDeliveryState(options)
    let t = 0
    const target = (direction === 'left' ? -1 : 1) * 0.2 * (options.targetDistance / options.sensitivity + options.motion.deadZone)
    function step(dx: number) {
      state = updatePenguinDeliveryState(state, frame(t, dx), baseline, options)
      t += 100
    }
    for (let round = 1; round <= 2; round++) {
      step(0)
      expect(state.phase).toBe('MOVE_TO_TARGET')
      for (let i = 0; i < 4; i++) step(-target)
      expect(state.targetsReached).toBe(round - 1)
      for (let i = 0; i < 220 && state.phase !== 'TARGET_REACHED'; i++) step(target)
      expect(state).toMatchObject({ phase: 'TARGET_REACHED', targetsReached: round, rounds: round - 1 })
      step(target)
      expect(state.phase).toBe('RETURN_TO_CENTER')
      for (let i = 0; i < 220 && state.phase !== 'ROUND_COMPLETE'; i++) step(0)
      expect(state).toMatchObject({ phase: 'ROUND_COMPLETE', rounds: round })
      step(0)
      expect(state).toMatchObject({ phase: 'CENTER_READY', direction })
    }
  })
  it('does not integrate jitter or score it as a target', () => {
    let state = createPenguinDeliveryState(penguin)
    for (let i = 0; i < 200; i++) {
      state = updatePenguinDeliveryState(state, frame(i * 50, i % 2 ? -0.003 : 0.003), baseline, penguin)
      expect(state.position).toBe(0.5)
    }
    expect(state.targetsReached).toBe(0)
  })
  it('freezes position and breaks dwell on pause, bad confidence, absent points or invalid baseline', () => {
    let state = updatePenguinDeliveryState(createPenguinDeliveryState(penguin), frame(0), baseline, penguin)
    state = updatePenguinDeliveryState(state, frame(100, 0.054), baseline, penguin)
    for (const reason of ['paused', 'visibility', 'missing', 'baseline', 'width']) {
      const f = frame(200, -0.05)
      if (reason === 'visibility') f.displayLandmarks[24].visibility = 0.1
      if (reason === 'missing') f.displayLandmarks.length = 12
      const b = reason === 'baseline' ? null : reason === 'width' ? { ...baseline, shoulderWidth: 1e-12 } : baseline
      const lost = updatePenguinDeliveryState(state, f, b, penguin, reason === 'paused')
      expect(lost).toMatchObject({ position: state.position, targetsReached: 0, holdStartedAt: null,
        status: reason === 'paused' ? 'PAUSED' : 'POSE_UNAVAILABLE' })
      const recovered = updatePenguinDeliveryState(lost, frame(300, 0.054), baseline, penguin)
      expect(recovered).toMatchObject({ position: lost.position, holdStartedAt: null, targetsReached: 0 })
    }
  })

  it('requires continuous stable input as well as displayed position inside the hit region', () => {
    let state = createPenguinDeliveryState(penguin)
    const target = 0.2 * (penguin.targetDistance / penguin.sensitivity + penguin.motion.deadZone)
    state = updatePenguinDeliveryState(state, frame(0), baseline, penguin)
    let now = 50
    const step = (dx: number) => {
      state = updatePenguinDeliveryState(state, frame(now, dx), baseline, penguin)
      now += 50
    }
    for (let i = 0; i < 400 && state.holdStartedAt === null; i++) step(target)
    const entered = state.holdStartedAt
    expect(entered).not.toBeNull()
    for (let i = 0; i < 8; i++) step(target)
    expect(state.targetsReached).toBe(0)
    step(0)
    expect(state.position).toBeGreaterThan(0.5 + penguin.targetDistance - penguin.targetRadius)
    expect(state.holdStartedAt).toBeNull()
    expect(state.targetsReached).toBe(0)
    for (let i = 0; i < 400 && !state.targetsReached; i++) step(target)
    expect(state.targetsReached).toBe(1)
  })

  it('resets motion and dwell across a long gap without snapping back to center', () => {
    const points = frame(0)
    let state = updatePenguinDeliveryState(createPenguinDeliveryState(penguin), points, baseline, penguin)
    for (let t = 50; t <= 500; t += 50) state = updatePenguinDeliveryState(state, frame(t, 0.08), baseline, penguin)
    expect(state.position).toBeGreaterThan(0.5)
    const interrupted = updatePenguinDeliveryState(state, frame(1200), baseline, penguin)
    expect(interrupted).toMatchObject({ status: 'POSE_UNAVAILABLE', position: state.position,
      holdStartedAt: null, motion: { velocity: 0 }, targetsReached: 0 })
    const resumed = updatePenguinDeliveryState(interrupted, frame(1250), baseline, penguin)
    expect(resumed.position).toBe(state.position)
  })
})
