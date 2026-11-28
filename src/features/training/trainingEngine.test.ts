import { expect, it } from 'vitest'
import { simulatedPose, TrainingEngine } from './trainingEngine'

function calibrate(engine: TrainingEngine) {
  for (let time = 0; time <= 2000; time += 50) engine.tick(time, simulatedPose({ x: 0.5, y: 0.5 }, 'left'), time)
  expect(engine.phase).toBe('running')
}

it('calibrates, scores a star through the pose pipeline, pauses and finishes', () => {
  const engine = new TrainingEngine('star-reach', 'left', 30)
  calibrate(engine)
  const target = engine.star.target
  for (let time = 2050; time <= 2400; time += 50) engine.tick(time, simulatedPose(target, 'left'), time)
  expect(engine.hits).toBe(1)
  expect(engine.totalTargets).toBe(2)
  const elapsed = engine.elapsedMs
  engine.pause()
  engine.tick(10000, simulatedPose(target, 'left'), 10000)
  expect(engine.elapsedMs).toBe(elapsed)
  expect(engine.hits).toBe(1)
  engine.resume()
  engine.tick(10050, [], 10050)
  expect(engine.elapsedMs).toBe(elapsed)
  expect(engine.cursor).toBeNull()
  engine.finish()
  expect(engine.phase).toBe('finished')
})

it('controls the boat with mirrored trunk shift and preserves hold/cooldown rules', () => {
  const engine = new TrainingEngine('boat-balance', 'left', 30)
  calibrate(engine)
  // Simulation maps display pointer x to boat x = 2 * (pointer.x - .5).
  const pointer = { x: 0.5 + engine.boatTarget / 2, y: 0.5 }
  for (let time = 2050; time <= 2400; time += 50) engine.tick(time, simulatedPose(pointer, 'left'), time)
  expect(engine.boat).toBeCloseTo(-0.35)
  expect(engine.hits).toBe(1)
  expect(engine.boatTarget).toBe(0.35)
  expect(engine.metrics().directionChanges).toBe(1)
  expect(engine.metrics().targetHoldSeconds).toBeGreaterThanOrEqual(0.3)
  engine.tick(2500, [], 2500)
  expect(engine.boat).toBeNull()
  expect(engine.hits).toBe(1)
})

it('freezes the clock on stale input and stops automatically at the configured duration', () => {
  const engine = new TrainingEngine('star-reach', 'left', 1)
  calibrate(engine)
  engine.tick(2400, simulatedPose({ x: 0.5, y: 0.5 }, 'left'), 2000)
  expect(engine.elapsedMs).toBe(0)
  for (let time = 2500; time <= 3600; time += 50) engine.tick(time, simulatedPose({ x: 0.5, y: 0.5 }, 'left'), time)
  expect(engine.phase).toBe('finished')
  expect(engine.elapsedMs).toBe(1000)
})
