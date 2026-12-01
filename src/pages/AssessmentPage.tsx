import { useState } from 'react'
import { Link } from 'react-router-dom'
import AssessmentTrial from '../components/assessment/AssessmentTrial'
import { demoNotice } from '../data/demoProfile'
import { defaultAssessmentPlan, directions, reachRanges, trunkRanges, type AssessmentPlan,
  type ReachResult, type TrunkResult } from '../features/assessment/assessmentProtocol'
import { AssessmentTask } from '../features/assessment/assessmentTask'
import { useDemoCase } from '../hooks/useDemoCase'
import { useCycleView } from '../hooks/useCycleView'
import { cycleSources, type CycleSource } from '../features/assessment/cycleView'
import { saveAssessment } from '../services/storage/assessmentStorage'
import type { DataSource } from '../types/training'

const directionNames = { left: '仅左侧', right: '仅右侧', both: '左右交替' }
const rangeNames = ['小', '中', '大']
const assessmentLabels = { camera: '真实摄像头采集', demo: '模拟操作 · 非真实患儿数据' }

interface Attempt {
  task: AssessmentTask
  profileId: string
  source: DataSource
  cycleId: string | null
  reach?: ReachResult
  trunk?: TrunkResult
}

function Results({ reach, trunk }: { reach: ReachResult; trunk: TrunkResult }) {
  return <dl className="assessment-results">
    <dt>上肢目标触及</dt><dd>{reach.hitTargets} / {reach.totalTargets} 次（{(reach.completionRate * 100).toFixed(0)}%）</dd>
    <dt>平均触及距离比</dt><dd>{reach.averageReachRatio.toFixed(3)}</dd>
    <dt>上肢有效用时</dt><dd>{reach.durationSeconds} 秒</dd>
    <dt>坐位侧移目标</dt><dd>{trunk.hitTargets} / {trunk.totalTargets} 次（{(trunk.completionRate * 100).toFixed(0)}%）</dd>
    <dt>返回中央次数</dt><dd>{trunk.returnedToCenterCount} 次</dd>
    {trunk.outcome && <><dt>坐位侧移采集状态</dt><dd>{trunk.outcome === 'timed-out' ? '已达时限 · 仅计完整回合' : '全部回合完成'}</dd></>}
    <dt>平均 / 最大躯干位移比</dt><dd>{trunk.averageShiftRatio.toFixed(3)} / {trunk.maxShiftRatio.toFixed(3)}</dd>
    <dt>坐位侧移有效用时</dt><dd>{trunk.durationSeconds} 秒</dd>
  </dl>
}

export default function AssessmentPage() {
  const { data } = useDemoCase()
  const { source, setSource, cycle, sessions, status, restart, postUnlocked, error: readError } = useCycleView()
  const [draft, setDraft] = useState(defaultAssessmentPlan)
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const plan = restart ? draft : cycle?.plan ?? draft

  const update = <K extends keyof AssessmentPlan,>(key: K, value: AssessmentPlan[K]) => {
    setDraft(previous => ({ ...previous, [key]: value }))
  }
  const advance = () => {
    if (!attempt) return
    if (attempt.task.task === 'reach') {
      setAttempt({ ...attempt, reach: attempt.task.reachResult(), task: new AssessmentTask('trunk', attempt.task.plan) })
    } else {
      setAttempt({ ...attempt, trunk: attempt.task.trunkResult() })
    }
  }
  const save = () => {
    if (!attempt?.reach || !attempt.trunk) return
    try {
      saveAssessment(attempt.profileId, attempt.source, attempt.task.plan, attempt.cycleId, attempt.reach, attempt.trunk)
      setAttempt(null)
      setError('')
      setMessage(attempt.cycleId ? '后测已保存。' : '前测已保存。完成并保存一次同来源训练后，就可以开始后测。')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请检查浏览器存储后重试。')
    }
  }

  return <><h1>运动功能评估</h1>
    <p className="notice">本页使用自定义任务指标观察任务表现。摄像头画面在本机处理，仅保存评估结果。评估结果仅用于 Demo 任务观察。</p>
    <label>数据来源 <select disabled={!!attempt} value={source}
      onChange={event => { setSource(event.target.value as CycleSource); setMessage(''); setError('') }}>
      {Object.entries(cycleSources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    {source !== 'fixture' && <section aria-label="本机评估">
      <h2>本机评估 · {attempt ? (attempt.cycleId ? '训练后' : '训练前') : '周期' + status}</h2>
      {readError && <p role="alert">{readError}</p>}
      {message && <p role="status">{message}</p>}
      {attempt ? <>
        {attempt.reach && attempt.trunk ? <>
          <h2>本次评估结果</h2><Results reach={attempt.reach} trunk={attempt.trunk} />
          {error && <p role="alert">{error}</p>}
          <button onClick={save}>{attempt.cycleId ? '保存后测结果' : '保存前测结果'}</button>
        </> : <AssessmentTrial key={attempt.task.task} task={attempt.task} source={attempt.source} done={advance} />}
        <div className="assessment-exit"><button onClick={() => { setAttempt(null); setError(''); setMessage('本次评估已退出。') }}>退出本次评估</button></div>
      </> : <>
        {restart && <p>已保留旧版前测。请用当前规则重新完成前测，再进行配对后测。</p>}
        <fieldset disabled={(!!cycle && !restart) || !!readError}><legend>{cycle && !restart ? '前测配置已锁定' : '任务配置'}</legend>
          <label>训练侧 <select value={plan.side} onChange={event => update('side', event.target.value as AssessmentPlan['side'])}>
            <option value="left">左手</option><option value="right">右手</option>
          </select></label>
          <label>上肢范围 <select value={plan.reachRange} onChange={event => update('reachRange', Number(event.target.value) as AssessmentPlan['reachRange'])}>
            {reachRanges.map((range, index) => <option key={range} value={range}>{rangeNames[index]}</option>)}
          </select></label>
          <label>坐位侧移方向 <select value={plan.direction} onChange={event => update('direction', event.target.value as AssessmentPlan['direction'])}>
            {directions.map(direction => <option key={direction} value={direction}>{directionNames[direction]}</option>)}
          </select></label>
          <label>坐位侧移范围 <select value={plan.trunkRange} onChange={event => update('trunkRange', Number(event.target.value) as AssessmentPlan['trunkRange'])}>
            {trunkRanges.map((range, index) => <option key={range} value={range}>{rangeNames[index]}</option>)}
          </select></label>
        </fieldset>
        <p>先完成上肢触及，再完成坐位侧移与回中。请由康复专业人员选择舒适范围，两次评估保持相同座椅和摄像头摆位。</p>
        {cycle && <p>本周期已保存同来源训练 {sessions.length} 次。</p>}
        {!cycle?.post && <div className="actions">
          {cycle && <Link to="/training">前往训练</Link>}
          <button disabled={!!readError || (!!cycle && !restart && !postUnlocked)} onClick={() => {
            setMessage('')
            setAttempt({ profileId: data.profile.id, source, cycleId: restart ? null : cycle?.id ?? null, task: new AssessmentTask('reach', { ...plan }) })
          }}>{restart ? '开始新版前测' : cycle ? '开始后测' : '开始前测'}</button>
        </div>}
      </>}
    </section>}
    {source !== 'fixture' && !attempt && [cycle?.pre, cycle?.post].map(record => record && <section key={record.id}>
      <h2>{record.phase === 'pre' ? '本机前测结果' : '本机后测结果'}</h2>
      <p>{assessmentLabels[record.source]} · <time dateTime={record.date}>{new Date(record.date).toLocaleString('zh-CN')}</time></p>
      <Results reach={record.reach} trunk={record.trunk} />
    </section>)}
    {source === 'fixture' && <><h2>预置演示案例</h2><p className="notice">{demoNotice}</p>
    {data.assessments.length ? data.assessments.map(a => <section key={a.id}><h2>{a.phase === 'pre' ? '训练前评估' : '训练后评估'}</h2>
      <p>{a.date} · 上肢目标触及 {a.reach.hitTargets} / {a.reach.totalTargets} 次 · 坐姿躯干目标 {a.trunk.hitTargets} / {a.trunk.totalTargets} 次</p>
    </section>) : <p>暂无评估记录，可在首页载入演示前测与后测。</p>}</>}</>
}
