import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useCamera } from '../../hooks/useCamera'
import { usePoseLandmarker } from '../../hooks/usePoseLandmarker'
import { usePoseLoop } from '../../hooks/usePoseLoop'
import { cameraErrorMessage } from './cameraErrorMessage'
import { CameraStatusContext } from './CameraStatus'
import PoseCanvas from './PoseCanvas'
import { requiredPoseIndices } from '../../services/pose/poseQuality'
import type { ArmSide, PoseLandmark } from '../../types/pose'
import { claimCamera } from '../../services/pose/cameraOwnership'
import type { RawPoseFrame } from '../../services/pose/rawPoseCapture'

const STARTUP_TIMEOUT_MS = 30_000

export type CameraLifecycle =
  | { phase: 'ready'; modelLoadMs: number; cameraStartMs: number }
  | { phase: 'starting' | 'closed' | 'error' }

interface CameraPanelProps {
  gameId?: string
  side?: ArmSide
  autoStart?: boolean
  onPose?: (landmarks: PoseLandmark[], timestamp: number) => void
  onVideoFrame?: () => void
  measurement?: {
    onFrame: (frame: RawPoseFrame) => void
    onLifecycle: (event: CameraLifecycle) => void
    overlay?: ReactNode
    aspectRatio?: string
  }
}

export default function CameraPanel({ gameId, side = 'left', autoStart = false, onPose, onVideoFrame, measurement }: CameraPanelProps) {
  const [active, setActive] = useState(autoStart)
  const cancelStartup = useRef<(() => void) | null>(null)
  const callback = useRef(onPose)
  callback.current = onPose
  const measure = useRef(measurement)
  measure.current = measurement
  const isMeasurement = !!measurement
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
    let release: (() => void) | null = null
    let cancelled = false
    let startupFinished = false
    let timeout: number
    const current = () => !cancelled
    const cancel = () => {
      if (cancelled) return
      cancelled = true
      cancelStartup.current = null
      window.clearTimeout(timeout)
      stopLoop()
      stopCamera()
      try { stopModel() } finally { if (startupFinished) release?.() }
      callback.current?.([], performance.now())
      const surface = canvas.current
      surface?.getContext('2d')?.clearRect(0, 0, surface.width, surface.height)
    }
    cancelStartup.current = cancel
    const fail = (message: string) => {
      if (cancelled) return
      cancel()
      setStatus(message)
      setActive(false)
      measure.current?.onLifecycle({ phase: 'error' })
    }
    async function run() {
      release = await claimCamera()
      if (!current()) return
      if (!release) {
        fail('另一个摄像头任务尚未释放，请稍后重试。')
        return
      }
      setDelegate('')
      setStatus('正在初始化本地姿态模型…')
      measure.current?.onLifecycle({ phase: 'starting' })
      const modelStartedAt = performance.now()
      timeout = window.setTimeout(() => fail('本地姿态模型初始化超时，请检查资源文件后重试。'), STARTUP_TIMEOUT_MS)
      let result
      try {
        result = await startModel(current)
      } catch (error) {
        fail(error instanceof Error && typeof error.message === 'string' && error.message.startsWith('本地姿态模型')
          ? error.message
          : '本地姿态模型初始化失败，请检查模型文件和 WASM 文件后重试。')
        return
      }
      if (!result || !current()) return
      window.clearTimeout(timeout)
      const modelLoadMs = performance.now() - modelStartedAt
      setDelegate(result.delegate)
      const preview = video.current
      const surface = canvas.current
      if (!preview || !surface) {
        fail(cameraErrorMessage(undefined))
        return
      }
      setStatus('等待摄像头授权…')
      const cameraStartedAt = performance.now()
      timeout = window.setTimeout(() => fail('摄像头启动超时，请检查设备和浏览器权限后重试。'), STARTUP_TIMEOUT_MS)
      try {
        if (!await startCamera(preview, current) || !current()) return
        window.clearTimeout(timeout)
        const required = requiredPoseIndices(gameId ?? '', side)
        if (isMeasurement) {
          measure.current?.onLifecycle({ phase: 'ready', modelLoadMs, cameraStartMs: performance.now() - cameraStartedAt })
          setStatus('摄像头已连接，正在读取画面。')
        }
        startLoop(result.model, preview, surface, required, setStatus, error => {
          const disconnected = '摄像头连接已中断，请重新启动。'
          fail(error instanceof Error && error.message === disconnected
            ? disconnected
            : '实时姿态识别中断，请重新启动摄像头。')
        }, (points, time) => callback.current?.(points, time), onVideoFrame,
        isMeasurement ? frame => measure.current?.onFrame(frame) : undefined)
      } catch (error) {
        fail(cameraErrorMessage(error))
      }
    }
    void run().finally(() => {
      startupFinished = true
      if (cancelled) release?.()
    })
    const pageHide = () => {
      cancel()
      setActive(false)
      setStatus('摄像头已关闭')
      measure.current?.onLifecycle({ phase: 'closed' })
    }
    window.addEventListener('pagehide', pageHide)
    return () => {
      window.removeEventListener('pagehide', pageHide)
      cancel()
    }
  }, [active, gameId, side, startCamera, stopCamera, startModel, stopModel, startLoop, stopLoop, onVideoFrame, isMeasurement])

  return <section aria-label="姿态识别"><h2>摄像头姿态识别</h2>
    <p role="status">{status}{delegate && active ? ' · ' + delegate + ' 模式' : ''}</p>
    <div className="camera-preview" style={measurement?.aspectRatio ? { aspectRatio: measurement.aspectRatio } : undefined}>
      <video ref={video} muted playsInline /><PoseCanvas ref={canvas} />{measurement?.overlay}
    </div>
    <div className="actions"><button disabled={active} onClick={() => setActive(true)}>启动摄像头</button>
      <button disabled={!active} onClick={() => {
        cancelStartup.current?.()
        setActive(false)
        setStatus('摄像头已关闭')
        measure.current?.onLifecycle({ phase: 'closed' })
      }}>关闭摄像头</button></div>
    {!measurement && <p>{gameId === 'rabbit-fruit'
      ? '请正面面对摄像头，让双肩及所选侧的肘、腕保持在画面内。'
      : '请正面面对摄像头，让左右肩和左右髋保持在画面内。'}</p>}
    <p>摄像头画面仅在当前设备本地用于实时姿态识别，本 Demo 不上传或保存原始视频。</p>
  </section>
}

