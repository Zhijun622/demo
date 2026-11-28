import { createContext } from 'react'

export const CameraStatusContext = createContext({ cameraStatus: '摄像头未连接', setCameraStatus: (_status: string) => {} })
