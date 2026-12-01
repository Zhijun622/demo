import { afterEach, expect, it, vi } from 'vitest'
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { claimCamera } from './cameraOwnership'
import { startRawPoseCapture } from './rawPoseCapture'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('reserves the shared lifecycle and releases only once', async () => {
  const release = await claimCamera()
  expect(release).toBeTypeOf('function')
  expect(await claimCamera()).toBeNull()
  release?.()
  const second = await claimCamera()
  release?.()
  expect(await claimCamera()).toBeNull()
  second?.()
})

it('honors an unavailable cross-tab Web Lock', async () => {
  const request = vi.fn((_name, _options, fn) => Promise.resolve(fn(null)))
  vi.stubGlobal('navigator', { locks: { request } })
  expect(await claimCamera()).toBeNull()
  expect(request).toHaveBeenCalledWith('rehab-camera-and-pose', { ifAvailable: true }, expect.any(Function))
})

const track = () => ({ readyState: 'live', getSettings: () => ({ deviceId: 'fixture' }),
  addEventListener: vi.fn(), removeEventListener: vi.fn() })

it('records raw points with separate frame, media and inference clocks, rejecting repeated or reversed frames', () => {
  let next: VideoFrameRequestCallback
  const camera = track()
  const cancel = vi.fn()
  const video = {
    srcObject: { getVideoTracks: () => [camera] }, readyState: 2, videoWidth: 640, videoHeight: 480,
    requestVideoFrameCallback: (handler: VideoFrameRequestCallback) => { next = handler; return 1 }, cancelVideoFrameCallback: cancel,
  } as unknown as HTMLVideoElement
  vi.spyOn(performance, 'now').mockReturnValueOnce(152).mockReturnValueOnce(160).mockReturnValue(230)
  const point = { x: -.02, y: .3, visibility: .4, presence: .6 }
  const detectForVideo = vi.fn((_video: HTMLVideoElement, _timestamp: number) => ({ landmarks: [[point]] }))
  const report = vi.fn()
  const stop = startRawPoseCapture({ detectForVideo } as unknown as PoseLandmarker, video, report, vi.fn())
  try {
    const emit = (mediaTime: number, presentationTime: number, presentedFrames: number) =>
      next!(presentationTime + 20, { mediaTime, presentationTime, presentedFrames } as VideoFrameCallbackMetadata)
    emit(.05, 120, 10)
    emit(.05, 125, 10)
    emit(.04, 121, 9)
    emit(.10, 119, 11)
    emit(.25, 205, 15)
    expect(report).toHaveBeenCalledTimes(2)
    expect(report.mock.calls[0][0]).toMatchObject({
      frameTimestampMs: 120, mediaTimeMs: 50, inferenceStartedAt: 152, inferenceCompletedAt: 160,
      points: [point], presentedFrames: 10, timestampMethod: 'video_frame_callback',
    })
    expect(detectForVideo.mock.calls.map(call => call[1])).toEqual([120, 205])
  } finally { stop() }
  expect(cancel).toHaveBeenCalledWith(1)
  expect(camera.removeEventListener).toHaveBeenCalledWith('ended', expect.any(Function))
})

it('uses the fallback only for readable video frames and flags its method', () => {
  let next: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (handler: FrameRequestCallback) => { next = handler; return 2 })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const video = { srcObject: { getVideoTracks: () => [track()] }, readyState: 1, currentTime: 0,
    videoWidth: 640, videoHeight: 480 } as unknown as HTMLVideoElement
  const report = vi.fn()
  const stop = startRawPoseCapture({ detectForVideo: () => ({ landmarks: [] }) } as unknown as PoseLandmarker, video, report, vi.fn())
  try {
    next!(1)
    Object.assign(video, { readyState: 2, currentTime: .03 })
    next!(20)
    next!(25)
    expect(report).toHaveBeenCalledOnce()
    expect(report.mock.calls[0][0]).toMatchObject({ frameTimestampMs: 20, mediaTimeMs: 30, timestampMethod: 'video_current_time' })
  } finally { stop() }
})
