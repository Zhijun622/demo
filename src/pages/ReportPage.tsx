import { Link } from 'react-router-dom'
import BeforeAfterChart from '../components/charts/BeforeAfterChart'
import TrainingTrendChart from '../components/charts/TrainingTrendChart'
import { demoNotice } from '../data/demoProfile'
import { buildReport, type ComparisonRow } from '../features/report/reportCalculator'
import { cycleSources, type CycleSource } from '../features/assessment/cycleView'
import { useDemoCase } from '../hooks/useDemoCase'
import { useCycleView } from '../hooks/useCycleView'

const sources: CycleSource[] = ['fixture', 'camera', 'demo']
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 })
const signed = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, signDisplay: 'exceptZero' })
const rate = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })
const signedRate = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1, signDisplay: 'exceptZero' })

function ReportDate({ value }: { value: string }) {
  return <time dateTime={value}>{value.length === 10 ? value : dateTime.format(new Date(value))}</time>
}

function metricText(value: number | undefined, unit: ComparisonRow['unit'], delta = false) {
  if (value === undefined) return '—'
  if (unit === 'rate') return delta ? signedRate.format(value * 100) + ' 个百分点' : rate.format(value * 100) + '%'
  const suffix = { count: ' 次', ratio: '', seconds: ' 秒' }[unit]
  return (delta ? signed : number).format(value) + suffix
}

export default function ReportPage() {
  const { data, load } = useDemoCase()
  const { source, setSource, cycle, sessions, status, restart, error, trainingMessage } = useCycleView()
  const local = source !== 'fixture'
  const report = buildReport(source, data, cycle, sessions)

  return <>
    <h1>旧版评估与训练历史</h1><p>协议按原记录保留。上肢目标触及与坐位侧移回中的历史值在这里查看。</p>
    <div className="actions report-sources" role="group" aria-label="报告数据来源">
      {sources.map(key => <button key={key} type="button" aria-pressed={key === source} onClick={() => setSource(key)}>
        {cycleSources[key]}
      </button>)}
    </div>
    <p className="notice">{source === 'camera'
      ? '真实摄像头采集 · 虚构演示档案 · 仅展示本机任务表现'
      : source === 'demo' ? '本机模拟输入 · ' + demoNotice : demoNotice}</p>
    {!data.cycle && <button type="button" onClick={load}>载入完整演示案例</button>}
    {error && <p role="alert">{error}</p>}
    {local && trainingMessage && <p role="status">{trainingMessage}</p>}

    <section aria-label="档案与周期">
      <h2>{data.profile.name} · {report.title ?? '训练概览'}</h2>
      <p>{data.profile.type} · 周期{status} · {cycle?('任务协议 v'+cycle.plan.version):'旧版历史口径'}</p>
      {report.pre && <p>前测 <ReportDate value={report.pre.date} />{report.post && <> 至后测 <ReportDate value={report.post.date} /></>}</p>}
      <p>共 {report.sessions.length} 次训练 · 累计 {number.format(report.totalSeconds)} 秒</p>
    </section>

    <section aria-label="前后测任务表现">
      <h2>前后测任务表现</h2>
      {report.summary && <p className="report-summary">{report.summary}</p>}
      {[report.pre, report.post].map(record => record?.trunk.outcome === 'timed-out' &&
        <p key={record.phase}>{record.phase === 'pre' ? '前测' : '后测'}坐位侧移采集达到时限，仅统计已回中的完整回合。</p>)}
      <p>评估值用于比较本 Demo 的任务表现，不能作为临床疗效结论。</p>
      {report.completionRates.length > 0 && <BeforeAfterChart data={report.completionRates} />}
      {report.pre ? <>
        {!report.post && <p>{restart ? '此旧版前测单独保留。' : '此旧版周期没有已配对的后测。'}</p>}
        <div className="table-wrap"><table className="report-metrics">
          <thead><tr><th scope="col">任务指标</th><th scope="col">训练前</th><th scope="col">训练后</th><th scope="col">差值</th><th scope="col">相对变化</th></tr></thead>
          <tbody>{report.metrics.map(({ label, unit, before, after, change }) => <tr key={label}>
            <th scope="row">{label}</th><td>{metricText(before, unit)}</td><td>{metricText(after, unit)}</td>
            <td>{metricText(change?.difference, unit, true)}</td>
            <td>{change?.percentageChange != null ? signedRate.format(change.percentageChange) + '%'
              : change && before === 0 ? '基线为 0' : '—'}</td>
          </tr>)}</tbody>
        </table></div>
      </> : <p>暂无前后测数据。{local && <>可前往<Link to="/assessment">运动功能评估</Link>。</>}</p>}
    </section>

    <section aria-label="训练过程趋势">
      <h2>训练过程趋势</h2>
      {report.sessions.length > 0
        ? <><p>按训练开始时间排列。不同游戏和配置的目标总数可能不同。</p>
            <TrainingTrendChart sessions={report.sessions} /></>
        : <p>当前来源暂无训练数据。</p>}
    </section>

    <section aria-label="训练记录时间线">
      <h2>训练记录时间线</h2>
      {report.sessions.length > 0 ? <ol className="report-timeline">{report.sessions.map(session => <li key={session.id}>
        <div><strong>{session.game}</strong><ReportDate value={session.startTime} /></div>
        <p>完成 {session.completedTargets} / {session.totalTargets} 个目标 · 用时 {number.format(session.durationSeconds)} 秒
          {session.metrics.returnedToCenterCount !== undefined && <> · 回中 {session.metrics.returnedToCenterCount} 次</>}</p>
      </li>)}</ol> : <p>完成训练并保存后，记录将在这里显示。</p>}
    </section>
  </>
}
