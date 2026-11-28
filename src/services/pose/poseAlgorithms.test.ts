import { describe, expect, it } from 'vitest'
import type { PoseLandmark } from '../../types/pose'
import { calculateAngle, clamp, distance2D, midpoint, normalizeByShoulderWidth } from '../../utils/math'
import { mirrorHorizontalShift, mirrorPoint, normalizedToCanvas } from '../../utils/coordinate'
import { isPoseUsable, requiredPoseIndices } from './poseQuality'
import { smoothPose } from './poseSmoother'
import { processPose } from './poseProcessor'

describe('geometry and coordinates', () => {
  it('calculates distance, midpoint, clamp and a right angle', () => {
    expect(distance2D({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
    expect(midpoint({ x: 0, y: 2 }, { x: 2, y: 4 })).toEqual({ x: 1, y: 3 })
    expect(calculateAngle({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBe(90)
    expect(clamp(3, -1, 1)).toBe(1)
    expect(normalizeByShoulderWidth(0.3, 0.2)).toBeCloseTo(1.5)
  })
  it('handles degenerate geometry and invalid bounds explicitly', () => {
    expect(calculateAngle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull()
    expect(normalizeByShoulderWidth(1, 0)).toBeNull()
    expect(normalizeByShoulderWidth(NaN, 0.2)).toBeNull()
    expect(() => clamp(NaN, 0, 1)).toThrow()
    expect(() => clamp(1, 2, 0)).toThrow()
  })
  it('maps mirrored camera coordinates once and scales both axes independently', () => {
    const point = { x: 0.2, y: 0.3 }
    expect(normalizedToCanvas(point, 640, 480)).toEqual({ x: 512, y: 144 })
    expect(normalizedToCanvas(point, 1920, 1080, false)).toEqual({ x: 384, y: 324 })
    expect(mirrorPoint(mirrorPoint(point)).x).toBeCloseTo(point.x)
    expect(mirrorHorizontalShift(0.2)).toBe(-0.2)
  })
})

describe('quality and smoothing', () => {
  const point = { x: 0.2, y: 0.3, visibility: 0.9 }
  it.each([undefined, { ...point, visibility: 0.49 }, { ...point, x: NaN }, { ...point, x: -0.1 }, { ...point, y: 1.1 }])('rejects unusable required points', value => {
    expect(isPoseUsable([value] as PoseLandmark[], [0])).toBe(false)
  })
  it('checks only required points and supports a selected arm', () => {
    expect(isPoseUsable([point], [0])).toBe(true)
    expect(isPoseUsable([point], [1])).toBe(false)
    expect(isPoseUsable([point], [])).toBe(false)
    expect(requiredPoseIndices('star-reach', 'right')).toEqual([11, 12, 14, 16])
  })
  it('uses EMA without changing confidence or mutating inputs', () => {
    const current = { x: 0.8, y: 0.7, visibility: 0.6 }
    const result = smoothPose([current], [point])[0]
    expect(result.x).toBeCloseTo(0.41)
    expect(result.y).toBeCloseTo(0.44)
    expect(result.visibility).toBe(0.6)
    expect(current.x).toBe(0.8)
    expect(() => smoothPose([current], [point], 0)).toThrow()
  })
  it('drops missing poses and restarts smoothing from the next valid frame', () => {
    const lost = processPose([{ ...point, visibility: 0.1 }], [point], [0])
    expect(lost).toEqual({ usable: false, landmarks: [] })
    const returned = { ...point, x: 0.8 }
    expect(processPose([returned], lost.landmarks, [0]).landmarks[0]).toEqual(returned)
  })
})
