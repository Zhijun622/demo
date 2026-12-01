import { useState, type MouseEvent } from 'react'
import { calibrateCamera, type CalibrationInput, type CameraCalibration, type CaptureSetup } from '../calibration/cameraCalibration'

export interface Mark { x: number; y: number }

export function CalibrationOverlay({ setup, marks, add }: {
  setup: CaptureSetup | null; marks: readonly Mark[]; add?: (point: Mark) => void
}) {
  function pick(event: MouseEvent<HTMLDivElement>) {
    if (!setup || !add) return
    const rect = event.currentTarget.getBoundingClientRect()
    const scale = Math.min(rect.width / setup.width, rect.height / setup.height)
    const width = setup.width * scale
    const height = setup.height * scale
    const x = (event.clientX - rect.left - (rect.width - width) / 2) / width
    const y = (event.clientY - rect.top - (rect.height - height) / 2) / height
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) add({ x, y })
  }
  return <div className={'motor-calibration-overlay' + (add ? ' picking' : '')} onClick={pick}>
    <div className="motor-frame-target" /><div className="motor-level-x" /><div className="motor-level-y" />
    {setup && <div className="motor-calibration-frame" style={{ aspectRatio: setup.width + '/' + setup.height }}>
      {marks.map((mark, i) => <span key={i} className="motor-mark" style={{ left: mark.x * 100 + '%', top: mark.y * 100 + '%' }}>{i + 1}</span>)}
    </div>}
  </div>
}

export function CalibrationForm({ setup, marks, save }: {
  setup: CaptureSetup
  marks: readonly Mark[]
  save: (calibration: CameraCalibration) => void
}) {
  const [input, setInput] = useState({ heightM: '', distanceM: '', tiltDeg: '', referenceLengthM: '', referenceLengthPx: '' })
  const [planeConfirmed, setPlaneConfirmed] = useState(false)
  const labels = { heightM: '摄像头高度（米）', distanceM: '摄像头到任务区域距离（米）',
    tiltDeg: '拍摄俯仰角（度）', referenceLengthM: '参照物实测长度（米）', referenceLengthPx: '参照物像素长度（可手动录入）' }
  const pixels = marks.length === 2 ? Math.hypot((marks[1].x - marks[0].x) * setup.width,
    (marks[1].y - marks[0].y) * setup.height) : null
  return <form className="motor-fields" onSubmit={event => {
    event.preventDefault()
    const parameters: CalibrationInput = {
      heightM: Number(input.heightM), distanceM: Number(input.distanceM), tiltDeg: input.tiltDeg.trim() ? Number(input.tiltDeg) : NaN,
      referenceLengthM: Number(input.referenceLengthM), referenceLengthPx: pixels ?? Number(input.referenceLengthPx), planeConfirmed,
    }
    save(calibrateCamera(setup, parameters, crypto.randomUUID(), Date.now()))
  }}>
    {(Object.keys(labels) as (keyof typeof labels)[]).map(field => <label key={field}>{labels[field]}
      <input aria-label={labels[field]} type="number" step="any" readOnly={field === 'referenceLengthPx' && pixels !== null}
        value={field === 'referenceLengthPx' && pixels !== null ? pixels.toFixed(2) : input[field]}
        onChange={event => setInput(previous => ({ ...previous, [field]: event.target.value }))} />
    </label>)}
    <label className="motor-check"><input type="checkbox" checked={planeConfirmed}
      onChange={event => setPlaneConfirmed(event.target.checked)} />已核对拍摄方向、水平参考线及参照物所在平面</label>
    <button type="submit">保存标定</button>
  </form>
}
