import { useCallback, useRef } from 'react'
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { createPoseLandmarker } from '../services/pose/poseLandmarker'

export function usePoseLandmarker() {
  const current = useRef<PoseLandmarker | null>(null)
  const stop = useCallback(() => {
    current.current?.close()
    current.current = null
  }, [])
  const start = useCallback(async (isCurrent: () => boolean) => {
    const result = await createPoseLandmarker()
    if (!isCurrent()) {
      result.model.close()
      return null
    }
    current.current = result.model
    return result
  }, [])
  return { start, stop }
}
