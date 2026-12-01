import { useCallback, useRef } from 'react'

export function useCamera() {
  const stream = useRef<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const stop = useCallback(() => {
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.srcObject = null
      videoRef.current = null
    }
  }, [])
  const start = useCallback(async (video: HTMLVideoElement, isCurrent: () => boolean) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('', window.isSecureContext ? 'NotFoundError' : 'SecurityError')
    }
    const next = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' } })
    if (!isCurrent()) {
      next.getTracks().forEach(track => track.stop())
      return false
    }
    stream.current = next
    videoRef.current = video
    video.srcObject = next
    await video.play()
    return isCurrent()
  }, [])
  return { start, stop }
}
