import { expect, it, vi } from 'vitest'
import type { PoseLandmark } from '../../types/pose'
import { drawPose } from './PoseCanvas'

it('draws mirrored shoulder landmarks at the expected pixels and clears lost poses', () => {
  const context = { clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn() }
  const canvas = { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement
  const video = { videoWidth: 640, videoHeight: 480 } as HTMLVideoElement
  const points: PoseLandmark[] = []
  points[11] = { x: 0.2, y: 0.3, visibility: 0.9 }
  points[12] = { x: 0.8, y: 0.3, visibility: 0.9 }
  drawPose(canvas, video, points)
  expect(canvas.width).toBe(640)
  expect(canvas.height).toBe(480)
  expect(context.arc.mock.calls[0]).toEqual([512, 144, 4, 0, 2 * Math.PI])
  expect(context.arc.mock.calls[1][0]).toBeCloseTo(128)
  expect(context.moveTo).toHaveBeenCalled()
  expect(context.lineTo).toHaveBeenCalled()
  context.arc.mockClear()
  drawPose(canvas, video, [])
  expect(context.clearRect).toHaveBeenLastCalledWith(0, 0, 640, 480)
  expect(context.arc).not.toHaveBeenCalled()
})
