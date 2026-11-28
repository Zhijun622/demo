import { useContext } from 'react'
import { CameraStatusContext } from '../camera/CameraStatus'
import { useDemoCase } from '../../hooks/useDemoCase'

export default function Topbar() {
  const { cameraStatus } = useContext(CameraStatusContext)
  const { data } = useDemoCase()
  return <header><strong>儿童运动康复训练平台</strong><span>虚构档案 · {data.profile.name}　周期{data.cycle ? '已完成' : '待开始'}　{cameraStatus}</span></header>
}

