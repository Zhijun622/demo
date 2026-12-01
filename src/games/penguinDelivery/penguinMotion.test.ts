import { expect, it } from 'vitest'
import { followPenguin, penguinTuning, stillPenguin } from './penguinMotion'

const { motion: options } = penguinTuning
const range = { min: 0.06, max: 0.94 }

function drive(position: number, targetPosition: number, frameMs: number, totalMs: number) {
  let state = { position, motion: { ...stillPenguin(position), targetPosition } }
  const samples = [state]
  for (let elapsed = 0; elapsed < totalMs - 1e-7; elapsed += frameMs) {
    state = followPenguin(state.position, state.motion, Math.min(frameMs, totalMs - elapsed), options, range)
    samples.push(state)
  }
  return samples
}

it.each([0.1, 0.9])('moves progressively toward %s and limits speed and acceleration even on a step input', target => {
  const samples = drive(0.5, target, 50, 20000)
  const direction = Math.sign(target - 0.5)
  const initial = samples[1]
  expect(direction * (initial.position - 0.5)).toBeGreaterThan(0)
  expect(Math.abs(initial.position - 0.5)).toBeLessThan(0.003)
  expect(Math.abs(samples[10].position - 0.5)).toBeGreaterThan(Math.abs(initial.position - 0.5))
  expect(Math.abs(samples[10].position - 0.5)).toBeLessThan(Math.abs(target - 0.5))
  const peakSpeed = Math.max(...samples.map(sample => Math.abs(sample.motion.velocity)))
  expect(peakSpeed).toBeCloseTo(options.maxSpeed, 3)
  for (let i = 1; i < samples.length; i++) {
    expect(Math.abs(samples[i].position - samples[i - 1].position)).toBeLessThanOrEqual(options.maxSpeed * 0.05 + 1e-9)
    // A browser frame can span braking to zero and the start of a reversal.
    const limit = Math.max(options.maxDeceleration, options.maxAcceleration)
    expect(Math.abs(samples[i].motion.velocity - samples[i - 1].motion.velocity)).toBeLessThanOrEqual(limit * 0.05 + 1e-9)
  }
  expect(samples.at(-1)!.position).toBeCloseTo(target, 3)
  expect(Math.abs(samples.at(-1)!.motion.velocity)).toBeLessThan(0.001)
})

it('returns gradually to the neutral position', () => {
  const samples = drive(0.63, 0.5, 50, 9000)
  expect(samples[1].position).toBeLessThan(0.63)
  expect(samples[1].position).toBeGreaterThan(0.62)
  expect(samples.at(-1)!.position).toBeCloseTo(0.5, 3)
  expect(Math.abs(samples.at(-1)!.motion.velocity)).toBeLessThan(0.001)
})

it('slows in the approach zone and ramps velocity through zero after reversal', () => {
  const destination = { x: .764, radius: .056 }
  let state = { position: .5, motion: { ...stillPenguin(.5), targetPosition: .9 } }
  for (let i = 0; i < 80; i++) state = followPenguin(state.position, state.motion, 50, options, range, destination)
  expect(state.motion.velocity).toBeCloseTo(options.maxSpeed)
  const reversed = followPenguin(state.position, { ...state.motion, targetPosition: .1 }, 50, options, range, destination)
  expect(reversed.motion.velocity).toBeGreaterThan(0)
  for (let i = 0; i < 180 && Math.abs(state.position - destination.x) > .015; i++)
    state = followPenguin(state.position, state.motion, 50, options, range, destination)
  expect(state.motion.slowing).toBe(true)
  expect(state.motion.velocity).toBeLessThan(options.maxSpeed * .65)
})

it('gives comparable positions across 10–60 fps for the same elapsed time', () => {
  for (const elapsed of [100, 500, 1000]) {
    const reference = drive(0.5, 0.9, 1000 / 60, elapsed).at(-1)!.position
    for (const fps of [10, 15, 20, 30]) {
      const result = drive(0.5, 0.9, 1000 / fps, elapsed).at(-1)!.position
      expect(Math.abs(result - reference) * 640).toBeLessThan(1)
    }
  }
})
