import type { PoseLandmarker } from '@mediapipe/tasks-vision'

export type CameraLandmark = Readonly<{ x: number; y: number; visibility: number; presence?: number }>
export interface RawPoseFrame {
  frameTimestampMs: number
  mediaTimeMs: number
  inferenceStartedAt: number
  inferenceCompletedAt: number
  timestampMethod: 'video_frame_callback' | 'video_current_time'
  presentedFrames: number | null
  width: number
  height: number
  cameraId: string | null
  points: readonly (CameraLandmark | null)[]
}

export function startRawPoseCapture(
  model: PoseLandmarker, video: HTMLVideoElement, report: (frame: RawPoseFrame) => void, fail: (error: unknown) => void,
) {
  const tracks = (video.srcObject as MediaStream).getVideoTracks()
  const nativeFrames = typeof video.requestVideoFrameCallback === 'function'
  let pending = 0
  let stopped = false
  let previousMediaTime = -Infinity
  let previousFrameTime = -Infinity
  const disconnected = () => fail(new Error('摄像头连接已中断，请重新启动。'))
  tracks.forEach(track => track.addEventListener('ended', disconnected))
  const trackWatch = globalThis.setInterval(() => {
    if (!stopped && tracks.every(track => track.readyState === 'ended')) disconnected()
  }, 300)

  function frame(now: number, metadata?: VideoFrameCallbackMetadata) {
    if (stopped) return
    try {
      if (tracks.every(track => track.readyState === 'ended')) {
        disconnected()
        return
      }
      const frameTimestampMs = metadata?.presentationTime ?? now
      const mediaTimeMs = 1000 * (metadata?.mediaTime ?? video.currentTime)
      if (video.srcObject && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 &&
        Number.isFinite(frameTimestampMs) && Number.isFinite(mediaTimeMs) &&
        frameTimestampMs > previousFrameTime && mediaTimeMs > previousMediaTime) {
        previousFrameTime = frameTimestampMs
        previousMediaTime = mediaTimeMs
        const inferenceStartedAt = performance.now()
        const raw = model.detectForVideo(video, frameTimestampMs).landmarks[0] ?? []
        const inferenceCompletedAt = performance.now()
        report({
          frameTimestampMs, mediaTimeMs, inferenceStartedAt, inferenceCompletedAt,
          timestampMethod: nativeFrames ? 'video_frame_callback' : 'video_current_time',
          presentedFrames: metadata?.presentedFrames ?? video.getVideoPlaybackQuality?.().totalVideoFrames ?? null,
          width: video.videoWidth, height: video.videoHeight,
          cameraId: tracks[0]?.getSettings().deviceId || null,
          points: raw.map(point => point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.visibility)
            ? { x: point.x, y: point.y, visibility: point.visibility, presence: point.presence } : null),
        })
      }
      if (!stopped) schedule()
    } catch (error) {
      fail(error)
    }
  }
  function schedule() {
    pending = nativeFrames ? video.requestVideoFrameCallback(frame) : requestAnimationFrame(frame)
  }
  schedule()
  return () => {
    if (stopped) return
    stopped = true
    globalThis.clearInterval(trackWatch)
    tracks.forEach(track => track.removeEventListener('ended', disconnected))
    if (nativeFrames) video.cancelVideoFrameCallback(pending)
    else cancelAnimationFrame(pending)
  }
}
