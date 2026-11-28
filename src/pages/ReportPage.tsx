import { useDemoCase } from '../hooks/useDemoCase'
import { demoNotice } from '../data/demoProfile'
import TrainingHistory from '../components/TrainingHistory'

export default function ReportPage() {
  const { data } = useDemoCase()
  const [pre, post] = data.assessments
  return <><h1>训练效果报告</h1><p className="notice">{demoNotice}</p>
    <h2>{data.profile.name} · {data.cycle?.title ?? '待开始周期'}</h2>
    {data.cycle && <p>{data.cycle.startDate} 至 {data.cycle.endDate} · 共 {data.sessions.length} 次训练 · 累计 {data.sessions.reduce((sum,s) => sum + s.durationSeconds,0) / 60} 分钟</p>}
    <section><h2>前后测任务表现</h2>{pre && post ? <table><thead><tr><th>任务指标</th><th>训练前</th><th>训练后</th></tr></thead>
      <tbody>{[
        ['上肢目标完成次数', pre.reach.hitTargets, post.reach.hitTargets],
        ['上肢目标完成率', Math.round(pre.reach.completionRate*100)+'%', Math.round(post.reach.completionRate*100)+'%'],
        ['平均触及距离比',pre.reach.averageReachRatio,post.reach.averageReachRatio],
        ['躯干目标完成次数',pre.trunk.hitTargets,post.trunk.hitTargets],
        ['躯干目标完成率',Math.round(pre.trunk.completionRate*100)+'%',Math.round(post.trunk.completionRate*100)+'%']
      ].map(([label,before,after]) => <tr key={label}><th>{label}</th><td>{before}</td><td>{after}</td></tr>)}</tbody></table> : <p>暂无前后测数据。</p>}</section>
    <TrainingHistory /></>
}
