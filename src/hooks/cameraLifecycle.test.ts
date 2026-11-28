import { afterEach, expect, it, vi } from 'vitest'
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { useCamera } from './useCamera'
import { usePoseLandmarker } from './usePoseLandmarker'
import { createPoseLandmarker } from '../services/pose/poseLandmarker'

// Exercise resource ownership directly, with isolated React ref/callback primitives.
vi.mock('react', () => ({ useRef: (value: unknown) => ({ current: value }), useCallback: (fn: unknown) => fn }))
vi.mock('../services/pose/poseLandmarker', () => ({ createPoseLandmarker: vi.fn() }))
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals() })

it('stops a stream that arrives after its page has been cancelled', async () => {
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } })
  const video = { srcObject: null, play: vi.fn() } as unknown as HTMLVideoElement
  expect(await useCamera().start(video, () => false)).toBe(false)
  expect(stop).toHaveBeenCalledOnce()
  expect(video.srcObject).toBeNull()
  expect(video.play).not.toHaveBeenCalled()
})

it('stops all tracks and detaches the video on repeated cleanup', async () => {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }]
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => tracks }) } })
  const video = { srcObject: null, play: vi.fn().mockResolvedValue(undefined), pause: vi.fn() } as unknown as HTMLVideoElement
  const camera = useCamera()
  await camera.start(video, () => true)
  camera.stop()
  camera.stop()
  tracks.forEach(track => expect(track.stop).toHaveBeenCalledOnce())
  expect(video.srcObject).toBeNull()
  expect(video.pause).toHaveBeenCalledOnce()
})

it('closes a model that finishes loading after cancellation', async () => {
  const close = vi.fn()
  vi.mocked(createPoseLandmarker).mockResolvedValue({ model: { close } as unknown as PoseLandmarker, delegate: 'CPU' })
  expect(await usePoseLandmarker().start(() => false)).toBeNull()
  expect(close).toHaveBeenCalledOnce()
})

it('releases a successfully loaded model only once', async () => {
  const close = vi.fn()
  vi.mocked(createPoseLandmarker).mockResolvedValue({ model: { close } as unknown as PoseLandmarker, delegate: 'CPU' })
  const pose = usePoseLandmarker()
  await pose.start(() => true)
  pose.stop()
  pose.stop()
  expect(close).toHaveBeenCalledOnce()
})
