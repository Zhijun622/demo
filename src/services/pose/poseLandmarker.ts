import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

export interface PoseModelConfig {
  name: 'MediaPipe Pose Landmarker Lite' | 'MediaPipe Pose Landmarker Full' | 'custom'
  url: string
  sha256: string
  tasksVisionVersion: '1.2.3'
  delegate: 'GPU' | 'CPU'
  numPoses: number
  runningMode: 'VIDEO'
  minPoseDetectionConfidence: number
  minPosePresenceConfidence: number
  minTrackingConfidence: number
}
export interface PoseLandmarkerHandle { model:PoseLandmarker; delegate:'GPU'|'CPU'; config?:PoseModelConfig }

async function digest(bytes:Uint8Array){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('')}

export async function createPoseLandmarker({ numPoses = 1, signal, modelUrl, includeConfig = false }: {
  numPoses?: number
  signal?: AbortSignal
  modelUrl?: string
  includeConfig?: boolean
} = {}):Promise<PoseLandmarkerHandle> {
  const base = import.meta.env.BASE_URL
  const vision = await FilesetResolver.forVisionTasks(base + 'wasm')
  const url=modelUrl ?? base + 'models/pose_landmarker_lite.task'
  const response = await fetch(url, { signal })
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('本地姿态模型加载失败，请检查模型文件。')
  }
  const modelAssetBuffer = new Uint8Array(await response.arrayBuffer())
  const sha256=await digest(modelAssetBuffer)
  const create = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetBuffer, delegate },
    runningMode: 'VIDEO', numPoses,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5
  })
  signal?.throwIfAborted()
  try {
    const model=await create('GPU'),config={name:url.includes('full')?'MediaPipe Pose Landmarker Full':url.includes('lite')?'MediaPipe Pose Landmarker Lite':'custom',url,sha256,tasksVisionVersion:'1.2.3',delegate:'GPU',numPoses,runningMode:'VIDEO',minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5} as PoseModelConfig
    return { model, delegate: 'GPU',...(includeConfig?{config}:{}) }
  } catch {
    signal?.throwIfAborted()
    try {
      const model=await create('CPU'),config={name:url.includes('full')?'MediaPipe Pose Landmarker Full':url.includes('lite')?'MediaPipe Pose Landmarker Lite':'custom',url,sha256,tasksVisionVersion:'1.2.3',delegate:'CPU',numPoses,runningMode:'VIDEO',minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5} as PoseModelConfig
      return { model, delegate: 'CPU',...(includeConfig?{config}:{}) }
    } catch (error) {
      throw new Error('本地姿态模型或 WASM 初始化失败，请检查资源文件及浏览器支持。', { cause: error })
    }
  }
}
