import { afterEach, expect, it, vi } from 'vitest'
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { usePoseLoop } from './usePoseLoop'
import { drawPose } from '../components/camera/PoseCanvas'

vi.mock('react', () => ({ useRef: (value: unknown) => ({ current: value }), useCallback: (fn: unknown) => fn }))
vi.mock('../components/camera/PoseCanvas', () => ({ drawPose: vi.fn() }))
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })
const stream = { getVideoTracks: () => [{ readyState: 'live' }] }

it('handles no person and low confidence, skips duplicate frames and cancels the loop', () => {
  let next: FrameRequestCallback
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { next = callback; return ++id })
  const cancel = vi.fn()
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const detect = vi.fn().mockReturnValueOnce({ landmarks: [] })
    .mockReturnValueOnce({ landmarks: [[{ x: 0.3, y: 0.2, visibility: 0.1 }]] })
    .mockReturnValue({ landmarks: [[{ x: 0.3, y: 0.2, visibility: 0.9 }]] })
  const video = { readyState: 2, currentTime: 1, srcObject: stream, videoWidth: 640, videoHeight: 480 } as unknown as HTMLVideoElement
  const report = vi.fn()
  const fail = vi.fn()
  const loop = usePoseLoop()
  const onFrame = vi.fn()
  loop.start({ detectForVideo: detect } as unknown as PoseLandmarker, video, {} as HTMLCanvasElement, [0], report, fail, undefined, onFrame)
  next!(0)
  next!(60)
  expect(detect).toHaveBeenCalledTimes(1)
  expect(onFrame).toHaveBeenCalledTimes(1)
  video.currentTime = 2
  next!(100)
  video.currentTime = 3
  next!(120)
  expect(detect).toHaveBeenCalledTimes(2)
  next!(160)
  expect(report.mock.calls.map(call => call[0])).toEqual(['未检测到人体，请进入画面。', '关键点不完整，请调整位置。动作判定已暂停。', '正常识别'])
  loop.stop()
  expect(cancel).toHaveBeenCalledWith(id)
  expect(fail).not.toHaveBeenCalled()
})

it('restarts smoothing after video frames stop arriving for a long interval', () => {
  let next: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { next = callback; return 1 })
  const detect = vi.fn().mockReturnValueOnce({ landmarks: [[{ x: 0.2, y: 0.3, visibility: 0.9 }]] })
    .mockReturnValue({ landmarks: [[{ x: 0.8, y: 0.3, visibility: 0.9 }]] })
  const video = { readyState: 2, currentTime: 1, srcObject: stream, videoWidth: 640, videoHeight: 480 } as unknown as HTMLVideoElement
  usePoseLoop().start({ detectForVideo: detect } as unknown as PoseLandmarker, video, {} as HTMLCanvasElement, [0], vi.fn(), vi.fn())
  next!(0)
  next!(200)
  video.currentTime = 2
  next!(400)
  expect(vi.mocked(drawPose).mock.calls[1][2][0].x).toBe(0.8)
})

it.each([
  { srcObject: null, videoWidth: 640, videoHeight: 480, readyState: 2 },
  { srcObject: stream, videoWidth: 0, videoHeight: 480, readyState: 2 },
  { srcObject: stream, videoWidth: 640, videoHeight: 480, readyState: 1 },
])('emits no frame evidence without a readable video frame: %j', state => {
  let next: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { next = callback; return 1 })
  const video = { ...state, currentTime: 0 } as unknown as HTMLVideoElement
  const onFrame = vi.fn()
  const detect = vi.fn()
  usePoseLoop().start({ detectForVideo: detect } as unknown as PoseLandmarker, video, {} as HTMLCanvasElement,
    [0], vi.fn(), vi.fn(), undefined, onFrame)
  next!(0)
  expect(onFrame).not.toHaveBeenCalled()
  expect(detect).not.toHaveBeenCalled()
})
