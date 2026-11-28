import { useDemoCase } from '../hooks/useDemoCase'
import { historicalGameTitle } from '../navigation'
import { useTrainingRecords } from '../hooks/useTrainingRecords'

export default function TrainingHistory() {
  const { data } = useDemoCase()
  const { sessions, message } = useTrainingRecords()
  return <><section><h2>训练记录</h2>{data.sessions.length ? <div className="table-wrap"><table>
    <thead><tr><th>训练时间</th><th>游戏</th><th>完成目标</th><th>时长</th></tr></thead>
    <tbody>{data.sessions.map(s => <tr key={s.id}><td>{s.startTime.slice(0,16).replace('T',' ')}</td><td>{historicalGameTitle(s.gameId)}</td><td>{s.completedTargets} / {s.totalTargets}</td><td>{s.durationSeconds} 秒</td></tr>)}</tbody>
    </table></div> : <p>暂无训练记录，可在首页载入完整演示案例。</p>}</section>
    <section><h2>本机训练记录</h2><p>每条记录标注输入来源，保存在独立的本机训练周期。</p>{message && <p role="status">{message}</p>}
      {sessions.length ? <div className="table-wrap"><table><thead><tr><th>开始时间</th><th>游戏</th><th>来源</th><th>完成目标</th><th>时长</th></tr></thead>
      <tbody>{sessions.map(s => <tr key={s.id}><td>{new Date(s.startTime).toLocaleString('zh-CN')}</td><td>{historicalGameTitle(s.gameId)}</td><td>{s.source === 'demo' ? '模拟输入 · 演示模拟数据' : '真实摄像头采集'}</td><td>{s.completedTargets} / {s.totalTargets}</td><td>{s.durationSeconds} 秒</td></tr>)}</tbody></table></div> : <p>暂无本机训练记录，完成游戏后可在此查看。</p>}
    </section></>
}

