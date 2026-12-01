import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { buildReport } from '../../features/report/reportCalculator'

export default function TrainingTrendChart({ sessions }: { sessions: ReturnType<typeof buildReport>['sessions'] }) {
  return <div className="report-chart" role="group" aria-label="逐次训练完成目标折线图">
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 250 }}>
      <LineChart data={sessions} margin={{ top: 10, right: 22, bottom: 2, left: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="#cbded7" />
        <XAxis dataKey="sequence" tickFormatter={n => '第' + n + '次'} />
        <YAxis width={36} allowDecimals={false} domain={[0, 'auto']} />
        <Tooltip labelFormatter={(label, payload) => `第 ${label} 次 · ${payload[0]?.payload.game ?? ''}`} />
        <Legend />
        <Line type="linear" dataKey="totalTargets" name="目标总数" stroke="#5c728a" strokeDasharray="5 4" strokeWidth={2} isAnimationActive={false} />
        <Line type="linear" dataKey="completedTargets" name="完成目标数" stroke="#17675a" strokeWidth={3} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>
}
