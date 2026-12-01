import { useEffect, useRef } from 'react'
import type { CaptureTaskId } from '../tasks/captureTasks'

export const taskGuides = {
  walk_10m: { text: '沿直线走到终点。', audio: 'motor-walk' },
  stand_quiet: { text: '有需要时扶好，站稳。', audio: 'motor-stand' },
  seated_go_no_go: { text: '红灯等一等，绿灯按一下。', audio: 'motor-button' },
} as const

export function useLocalCue() {
  const current = useRef<HTMLAudioElement | null>(null)
  const stop = () => { current.current?.pause(); current.current = null }
  useEffect(() => () => { current.current?.pause() }, [])
  return { stop, play(name: string) {
    stop()
    const audio = new Audio(import.meta.env.BASE_URL + 'audio/' + name + '.wav')
    current.current = audio
    void audio.play().catch(() => {})
  } }
}

export default function TaskGuide({ taskId }: { taskId: CaptureTaskId }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let start: number | null = null
    let handle = 0
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const walk = taskId === 'walk_10m'
    const button = taskId === 'seated_go_no_go'
    const line = (a: number, b: number, c: number, d: number, color: string, width: number) => {
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d)
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke()
    }
    const circle = (x: number, y: number, r: number, color: string) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill()
    }
    const draw = (now: number) => {
      start ??= now
      const progress = reduced ? 0.72 : (now - start) % 4600 / 4600
      const green = progress > .44
      ctx.fillStyle = '#f5efe7'; ctx.fillRect(0, 0, 560, 218)
      ctx.fillStyle = '#d9ebe3'; ctx.fillRect(0, 168, 560, 50)
      if (walk) {
        line(69, 176, 487, 176, '#fcfcf6', 28)
        line(72, 164, 72, 188, '#436499', 5)
        line(486, 164, 486, 188, '#436499', 5)
        ctx.fillStyle = '#224740'; ctx.font = 'bold 18px sans-serif'
        ctx.fillText('起点', 47, 207); ctx.fillText('终点', 467, 207)
      } else if (button) {
        line(184, 127, 184, 171, '#875c57', 10)
        line(181, 131, 212, 131, '#875c57', 12)
        line(324, 128, 396, 128, '#875c57', 12)
        line(349, 132, 349, 174, '#875c57', 9)
        circle(365, 105, 18, green ? '#1f7b51' : '#a63d38')
        ctx.fillStyle = '#234442'; ctx.font = 'bold 21px sans-serif'
        ctx.fillText(green ? '按一下' : '等一等', 328, 72)
      } else {
        line(330, 62, 330, 174, '#456c69', 10)
        line(330, 105, 374, 105, '#456c69', 12)
        line(315, 173, 374, 173, '#456c69', 7)
      }
      const x = walk ? 83 + 398 * Math.min(1, progress / .9) : button ? 210 : 280
      const step = walk && progress < .9 ? Math.sin(progress * 50) * 15 : 0
      if (button) {
        line(x, 120, x + 17, 140, '#46628a', 13)
        line(x + 17, 140, x + 18, 168, '#46628a', 12)
        line(x + 18, 168, x + 30, 170, '#fdf8ef', 8)
      } else {
        line(x - 7, 118, x - 10 + step, 166, '#46628a', 12)
        line(x + 7, 118, x + 10 - step, 166, '#30476c', 12)
        line(x - 10 + step, 166, x - 4 + step, 169, '#fff9ed', 8)
        line(x + 10 - step, 166, x + 17 - step, 169, '#fff9ed', 8)
      }
      line(x, 86, x, 121, '#247e70', 26)
      const handX = walk ? x + 12 - step / 2 : button ? green ? 346 : x + 38 : 326
      line(x + 5, 89, x + (button ? 45 : 16), 101, '#247e70', 12)
      line(x + (button ? 45 : 16), 101, handX, button && green ? 105 : 106, '#e9a479', 8)
      circle(x, 61, 20, '#4d322c'); circle(x + 1, 66, 16, '#efb88b')
      circle(x + 7, 65, 2, '#3c2925')
      if (!reduced) handle = requestAnimationFrame(draw)
    }
    handle = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(handle)
  }, [taskId])
  return <div className="motor-guide"><canvas ref={canvas} width={560} height={218} aria-label={taskGuides[taskId].text} />
    <p>{taskGuides[taskId].text}</p></div>
}
