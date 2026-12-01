import { Link } from 'react-router-dom'
import ProfileCard from '../components/ProfileCard'
import { demoNotice } from '../data/demoProfile'
import { useDemoCase } from '../hooks/useDemoCase'
import { useCycleView } from '../hooks/useCycleView'
import { cycleSources, type CycleSource } from '../features/assessment/cycleView'

export default function DashboardPage() {
  const { data, load } = useDemoCase()
  const { source, setSource, pre, post, sessions, status, error, trainingMessage } = useCycleView()
  const latest = sessions.reduce<typeof sessions[number] | undefined>((recent, session) =>
    !recent || Date.parse(session.startTime) > Date.parse(recent.startTime) ? session : recent, undefined)
  return <><h1>首页总览</h1><p>通过游戏化训练，记录上肢触及与坐姿控制任务的前后表现。</p>
    <p className="notice">{source === 'camera' ? '真实摄像头采集 · 虚构演示档案' : demoNotice}</p>
    <label>数据来源 <select value={source} onChange={event => setSource(event.target.value as CycleSource)}>
      {Object.entries(cycleSources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    {error && <p role="alert">{error}</p>}
    {source !== 'fixture' && trainingMessage && <p role="status">{trainingMessage}</p>}
    <div className="overview"><ProfileCard /><section><h2>{(source === 'fixture' && data.cycle?.title) || '旧版任务与训练记录'}</h2>
      <dl><dt>旧版任务状态</dt><dd>{status}</dd>
      <dt>训练前评估</dt><dd>{pre ? '已完成' : '待评估'}</dd>
      <dt>训练状态</dt><dd>{sessions.length ? '已有训练记录' : '暂无记录'}</dd>
      <dt>已完成训练</dt><dd>{sessions.length} 次</dd>
      <dt>最近一次训练</dt><dd>{latest?.startTime.slice(0,16).replace('T',' ') ?? '暂无记录'}</dd>
      <dt>训练后评估</dt><dd>{post ? '已完成' : '待评估'}</dd></dl>
    </section></div>
    <div className="actions"><Link to="/training">开始康复训练</Link><Link to="/assessment">运动功能评估 · 20 项</Link><Link to="/report">查看统一评估报告</Link><button onClick={load}>载入完整演示案例</button></div>
  </>
}
