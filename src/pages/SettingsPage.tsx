import { useDemoCase } from '../hooks/useDemoCase'

export default function SettingsPage() {
  const { load, reset } = useDemoCase()
  return <><h1>演示设置</h1><section><h2>本地演示案例</h2>
    <p>恢复案例将载入虚构档案、两次评估和六次训练。恢复初始状态将清空旧版案例、旧版评估及未关联新版评估周期的本机游戏记录，保留虚构档案。</p>
    <div className="actions"><button onClick={() => { if (window.confirm('恢复完整演示案例？')) load() }}>恢复演示案例</button>
    <button onClick={() => { if (window.confirm('清空旧版案例、旧版评估和未关联新版评估周期的游戏记录，恢复初始状态？')) reset() }}>恢复初始状态</button></div></section>
    <section><h2>摄像头与隐私</h2><p>摄像头未连接。摄像头画面仅在当前设备本地用于实时姿态识别，本 Demo 不上传或保存原始视频。</p></section></>
}
