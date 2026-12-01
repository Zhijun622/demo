import { useCallback, useRef } from 'react'
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { drawPose } from '../components/camera/PoseCanvas'
import { processPose } from '../services/pose/poseProcessor'
import type { PoseLandmark } from '../types/pose'
import { startRawPoseCapture, type RawPoseFrame } from '../services/pose/rawPoseCapture'

export function usePoseLoop() {
  const frame = useRef(0)
  const stopRaw = useRef<(() => void) | null>(null)
  const stop = useCallback(() => {
    if (stopRaw.current) {
      stopRaw.current()
      stopRaw.current = null
    } else cancelAnimationFrame(frame.current)
  }, [])
  const start = useCallback((model: PoseLandmarker, video: HTMLVideoElement, canvas: HTMLCanvasElement, required: number[], report: (message: string) => void, fail: (error: unknown) => void, onPose?: (landmarks: PoseLandmark[], timestamp: number) => void, onVideoFrame?: () => void, onRawFrame?: (frame: RawPoseFrame) => void) => {
    if (onRawFrame) {
      stopRaw.current = startRawPoseCapture(model, video, onRawFrame, fail)
      return
    }
    let lastTime = -1
    let lastFrame = -Infinity
    let previousStatus = ''
    let previousPose: PoseLandmark[] = []
    function loop(now: number) {
      try {
        if (video.srcObject && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 &&
          video.currentTime !== lastTime && now - lastFrame >= 50) {
          if (now - lastFrame > 150) previousPose = []
          lastTime = video.currentTime
          lastFrame = now
          onVideoFrame?.()
          const landmarks = model.detectForVideo(video, now).landmarks[0] ?? []
          const { usable, landmarks: processed } = processPose(landmarks, previousPose, required)
          previousPose = processed
          drawPose(canvas, video, processed)
          // Game input becomes available after synchronous inference has completed.
          onPose?.(processed, performance.now())
          const status = !landmarks.length ? '未检测到人体，请进入画面。' : usable ? '正常识别' : '关键点不完整，请调整位置。动作判定已暂停。'
          if (status !== previousStatus) {
            previousStatus = status
            report(status)
          }
        }
        if (video.srcObject && (video.srcObject as MediaStream).getVideoTracks().every(track => track.readyState === 'ended')) throw new Error('摄像头连接已中断，请重新启动。')
        frame.current = requestAnimationFrame(loop)
      } catch (error) {
        fail(error)
      }
    }
    frame.current = requestAnimationFrame(loop)
  }, [])
  return { start, stop }
}
