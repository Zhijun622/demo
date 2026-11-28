import { useDemoCase } from '../hooks/useDemoCase'
import { demoNotice } from '../data/demoProfile'

export default function AssessmentPage() {
  const { data } = useDemoCase()
  return <><h1>运动功能评估</h1><p className="notice">{demoNotice}</p>
    {data.assessments.length ? data.assessments.map(a => <section key={a.id}><h2>{a.phase === 'pre' ? '训练前评估' : '训练后评估'}</h2>
      <p>{a.date} · 上肢目标触及 {a.reach.hitTargets} / {a.reach.totalTargets} 次 · 坐姿躯干目标 {a.trunk.hitTargets} / {a.trunk.totalTargets} 次</p>
    </section>) : <p>暂无评估记录，可在首页载入演示前测与后测。</p>}</>
}
