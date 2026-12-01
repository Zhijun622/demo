import { useContext } from 'react'
import { useLocation } from 'react-router-dom'
import { CameraStatusContext } from '../camera/CameraStatus'
import { useDemoCase } from '../../hooks/useDemoCase'
import { useCycleView } from '../../hooks/useCycleView'
import { cycleSources } from '../../features/assessment/cycleView'

export default function Topbar() {
  const { cameraStatus } = useContext(CameraStatusContext)
  const { data } = useDemoCase()
  const { source, status } = useCycleView()
  const { pathname, search } = useLocation()
  return <header><strong>儿童运动康复训练平台</strong>
    {pathname.replace(/\/$/, '') === '/assessment'
      ? <span>运动评估 · 本地视频分析</span>
      : pathname.startsWith('/training') && new URLSearchParams(search).has('cycle') ? <span>同周期康复训练 · {cameraStatus}</span>
      : <span>虚构档案 · {data.profile.name}　{cycleSources[source]}　周期{status}　{cameraStatus}</span>}
  </header>
}

