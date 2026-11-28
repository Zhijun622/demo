import { forwardRef } from 'react'
import { PoseLandmarker } from '@mediapipe/tasks-vision'
import type { PoseLandmark } from '../../types/pose'
import { normalizedToCanvas } from '../../utils/coordinate'
import { isLandmarkUsable } from '../../services/pose/poseQuality'

export function drawPose(canvas: HTMLCanvasElement, video: HTMLVideoElement, landmarks: PoseLandmark[]) {
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
  }
  const context = canvas.getContext('2d')
  if (!context) throw new Error('浏览器无法创建骨骼绘图画布。')
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#39ffb0'
  context.lineWidth = 3
  for (const connection of PoseLandmarker.POSE_CONNECTIONS) {
    const start = landmarks[connection.start]
    const end = landmarks[connection.end]
    if (!isLandmarkUsable(start) || !isLandmarkUsable(end)) continue
    const a = normalizedToCanvas(start, canvas.width, canvas.height)
    const b = normalizedToCanvas(end, canvas.width, canvas.height)
    context.beginPath()
    context.moveTo(a.x, a.y)
    context.lineTo(b.x, b.y)
    context.stroke()
  }
  context.fillStyle = '#fff'
  for (const point of landmarks) {
    if (!isLandmarkUsable(point)) continue
    const pixel = normalizedToCanvas(point, canvas.width, canvas.height)
    context.beginPath()
    context.arc(pixel.x, pixel.y, 4, 0, Math.PI * 2)
    context.fill()
  }
}

export default forwardRef<HTMLCanvasElement>(function PoseCanvas(_, ref) {
  return <canvas ref={ref} aria-label="实时人体骨骼关键点" />
})
