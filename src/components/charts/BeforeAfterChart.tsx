import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { buildReport } from '../../features/report/reportCalculator'

export default function BeforeAfterChart({ data }: { data: ReturnType<typeof buildReport>['completionRates'] }) {
  return <div className="report-chart" role="group" aria-label="前后测任务完成率柱状图">
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 250 }}>
      <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="#cbded7" />
        <XAxis dataKey="task" />
        <YAxis width={52} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={n => n + '%'} />
        <Tooltip formatter={value => typeof value === 'number' ? value.toFixed(1) + '%' : ''} />
        <Legend />
        <Bar dataKey="before" name="训练前" fill="#5c728a" radius={[5, 5, 0, 0]} maxBarSize={48} isAnimationActive={false} />
        <Bar dataKey="after" name="训练后" fill="#17675a" radius={[5, 5, 0, 0]} maxBarSize={48} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  </div>
}
