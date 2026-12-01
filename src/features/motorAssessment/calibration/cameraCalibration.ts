import type { BodySide, MotorView } from '../../../types/motorAssessment'

export interface CaptureSetup {
  viewType: MotorView
  nearSide: BodySide | null
  cameraId: string | null
  width: number
  height: number
  mirror: boolean
  setupRevision: string
}

export interface CalibrationInput {
  heightM: number
  distanceM: number
  tiltDeg: number
  referenceLengthM: number
  referenceLengthPx: number
  planeConfirmed: boolean
}

export type CameraCalibration = CalibrationInput & CaptureSetup & {
  id: string
  calibratedAt: string
} & ({ status: 'valid'; metersPerPixel: number } | { status: 'invalid'; metersPerPixel: null; reason: string })

export const calibrationLifetimeMs = 30 * 60 * 1000

export function calibrateCamera(setup: CaptureSetup, input: CalibrationInput, id: string, now: number): CameraCalibration {
  const base = { ...setup, ...input, id, calibratedAt: new Date(now).toISOString() }
  const dimensions = [setup.width, setup.height, input.heightM, input.distanceM, input.referenceLengthM, input.referenceLengthPx]
  const metersPerPixel = input.referenceLengthM / input.referenceLengthPx
  if (!input.planeConfirmed || (setup.viewType === 'side') !== (setup.nearSide !== null) ||
    dimensions.some(value => !Number.isFinite(value) || value <= 0) ||
    !Number.isFinite(metersPerPixel) || metersPerPixel <= 0 ||
    !Number.isFinite(input.tiltDeg) || Math.abs(input.tiltDeg) >= 90 ||
    input.referenceLengthPx > Math.hypot(setup.width, setup.height)) {
    return { ...base, status: 'invalid', metersPerPixel: null, reason: '请确认参照物位于任务平面，并检查实测尺寸和标定点。' }
  }
  return { ...base, status: 'valid', metersPerPixel }
}

export function calibrationIssue(calibration: CameraCalibration | null, setup: CaptureSetup, now: number) {
  if (!calibration) return '请完成本次视角的二维标定。'
  if (calibration.status === 'invalid') return calibration.reason
  if (calibration.viewType !== setup.viewType || calibration.nearSide !== setup.nearSide) return '拍摄视角已改变，请重新标定。'
  if (calibration.setupRevision !== setup.setupRevision || calibration.cameraId !== setup.cameraId ||
    calibration.width !== setup.width || calibration.height !== setup.height || calibration.mirror !== setup.mirror) {
    return '摄像头位置或画面配置已改变，请重新标定。'
  }
  const age = now - Date.parse(calibration.calibratedAt)
  return !Number.isFinite(age) || age < 0 || age >= calibrationLifetimeMs ? '标定已过期，请重新标定。' : null
}
