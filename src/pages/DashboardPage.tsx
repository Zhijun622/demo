import { Link } from 'react-router-dom'
import ProfileCard from '../components/ProfileCard'
import { demoNotice } from '../data/demoProfile'
import { useDemoCase } from '../hooks/useDemoCase'

export default function DashboardPage() {
  const { data, load } = useDemoCase()
  const latest = data.sessions.at(-1)
  return <><h1>首页总览</h1><p>通过游戏化训练，记录上肢触及与坐姿控制任务的前后表现。</p>
    <p className="notice">{demoNotice}</p>
    <div className="overview"><ProfileCard /><section><h2>{data.cycle?.title ?? '当前训练周期'}</h2>
      <dl><dt>周期状态</dt><dd>{data.cycle ? '已完成' : '待开始'}</dd>
      <dt>训练前评估</dt><dd>{data.assessments.some(a => a.phase === 'pre') ? '已完成' : '待评估'}</dd>
      <dt>已完成训练</dt><dd>{data.sessions.length} 次</dd>
      <dt>最近一次训练</dt><dd>{latest?.startTime.slice(0,16).replace('T',' ') ?? '暂无记录'}</dd>
      <dt>训练后评估</dt><dd>{data.assessments.some(a => a.phase === 'post') ? '已完成' : '待评估'}</dd></dl>
    </section></div>
    <div className="actions"><Link to="/training">开始康复训练</Link><Link to="/report">查看训练效果报告</Link><button onClick={load}>载入完整演示案例</button></div>
  </>
}
