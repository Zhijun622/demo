import { useContext, useEffect, useRef, useState } from 'react'
import { useCamera } from '../../hooks/useCamera'
import { usePoseLandmarker } from '../../hooks/usePoseLandmarker'
import { usePoseLoop } from '../../hooks/usePoseLoop'
import { CameraStatusContext } from './CameraStatus'
import PoseCanvas from './PoseCanvas'
import { requiredPoseIndices } from '../../services/pose/poseQuality'
import type { ArmSide, PoseLandmark } from '../../types/pose'

function errorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return '摄像头权限被拒绝，请在浏览器中允许摄像头后重试。'
    if (error.name === 'NotFoundError') return '未找到摄像头，请连接设备后重试。'
    if (error.name === 'NotReadableError') return '无法读取摄像头，请检查设备是否被其他应用占用。'
  }
  return error instanceof Error ? error.message : '初始化失败，请检查本地模型、WASM 文件和摄像头。'
}

export default function CameraPanel({ gameId, side = 'left', autoStart = false, onPose, onVideoFrame }: { gameId: string; side?: ArmSide; autoStart?: boolean; onPose?: (landmarks: PoseLandmark[], timestamp: number) => void; onVideoFrame?: () => void }) {
  const [active, setActive] = useState(autoStart)
  const callback = useRef(onPose)
  callback.current = onPose
  const [status, setStatus] = useState('摄像头未连接')
  const [delegate, setDelegate] = useState('')
  const { setCameraStatus } = useContext(CameraStatusContext)
  useEffect(() => { setCameraStatus(status); return () => setCameraStatus('摄像头未连接') }, [status, setCameraStatus])
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { start: startCamera, stop: stopCamera } = useCamera()
  const { start: startModel, stop: stopModel } = usePoseLandmarker()
  const { start: startLoop, stop: stopLoop } = usePoseLoop()

  useEffect(() => {
    if (!active) return
    let cancelled = false
    const current = () => !cancelled
    const release = () => {
      stopLoop()
      stopCamera()
      stopModel()
      callback.current?.([], performance.now())
      const surface = canvas.current
      surface?.getContext('2d')?.clearRect(0, 0, surface.width, surface.height)
    }
    const fail = (error: unknown) => {
      if (cancelled) return
      release()
      setStatus(errorMessage(error))
      setActive(false)
    }
    async function run() {
      try {
        setDelegate('')
        setStatus('正在初始化本地姿态模型…')
        const result = await startModel(current)
        if (!result || !current()) return
        setDelegate(result.delegate)
        setStatus('等待摄像头授权…')
        if (!video.current || !await startCamera(video.current, current) || !current()) return
        if (!canvas.current || !video.current) return
        const required = requiredPoseIndices(gameId, side)
        startLoop(result.model, video.current, canvas.current, required, setStatus, fail,
          (points, time) => callback.current?.(points, time), onVideoFrame)
      } catch (error) {
        fail(error)
      }
    }
    void run()
    return () => { cancelled = true; release() }
  }, [active, gameId, side, startCamera, stopCamera, startModel, stopModel, startLoop, stopLoop, onVideoFrame])

  return <section aria-label="姿态识别"><h2>摄像头姿态识别</h2>
    <p role="status">{status}{delegate && active ? ' · ' + delegate + ' 模式' : ''}</p>
    <div className="camera-preview"><video ref={video} muted playsInline /><PoseCanvas ref={canvas} /></div>
    <div className="actions"><button disabled={active} onClick={() => setActive(true)}>启动摄像头</button>
      <button disabled={!active} onClick={() => { setActive(false); setStatus('摄像头已关闭') }}>关闭摄像头</button></div>
    <p>{gameId === 'rabbit-fruit'
      ? '请正面面对摄像头，让双肩及所选侧的肘、腕保持在画面内。'
      : '请正面面对摄像头，让左右肩和左右髋保持在画面内。'}</p>
    <p>摄像头画面仅在当前设备本地用于实时姿态识别，本 Demo 不上传或保存原始视频。</p>
  </section>
}

