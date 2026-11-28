import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

export async function createPoseLandmarker() {
  const base = import.meta.env.BASE_URL
  const vision = await FilesetResolver.forVisionTasks(base + 'wasm')
  const response = await fetch(base + 'models/pose_landmarker_lite.task')
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('本地姿态模型加载失败，请检查模型文件。')
  }
  const modelAssetBuffer = new Uint8Array(await response.arrayBuffer())
  const create = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetBuffer, delegate },
    runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5
  })
  try {
    return { model: await create('GPU'), delegate: 'GPU' as const }
  } catch {
    try {
      return { model: await create('CPU'), delegate: 'CPU' as const }
    } catch (error) {
      throw new Error('本地姿态模型或 WASM 初始化失败，请检查资源文件及浏览器支持。', { cause: error })
    }
  }
}
