import { CameraStatusContext } from './components/camera/CameraStatus'
import { useEffect, useState } from 'react'
import { DemoContext } from './hooks/useDemoCase'
import { completeCase, emptyCase, readCase, storageKey, writeCase, type DemoCase } from './services/storage/storageService'
import AppLayout from './components/layout/AppLayout'
import { clearTrainingSessions } from './services/storage/trainingStorage'

export default function App() {
  const [cameraStatus, setCameraStatus] = useState('摄像头未连接')
  const [{ data, message }, setState] = useState(readCase)
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setState(readCase())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function update(next: DemoCase) {
    try {
      writeCase(next)
      if (!next.cycle) {
        clearTrainingSessions()
        window.dispatchEvent(new Event('training-records-changed'))
      }
      setState({ data: next, message: next.cycle ? '完整演示案例已载入。' : '已恢复初始状态。' })
    } catch {
      setState(previous => ({ ...previous, message: '本地存储操作失败，请检查浏览器存储权限或剩余空间。' }))
    }
  }
  return <CameraStatusContext.Provider value={{ cameraStatus, setCameraStatus }}><DemoContext.Provider value={{ data, load: () => update(completeCase), reset: () => update(emptyCase) }}>
    <AppLayout message={message} />
  </DemoContext.Provider></CameraStatusContext.Provider>
}

