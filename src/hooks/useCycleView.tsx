import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { selectCycle, cycleSources, type CycleSource } from '../features/assessment/cycleView'
import { readAssessmentCycle } from '../services/storage/assessmentStorage'
import { useDemoCase } from './useDemoCase'
import { useTrainingRecords } from './useTrainingRecords'

const preferenceKey = 'rehab-demo-cycle-source'
export function readCycleSource(): CycleSource | null {
  try {
    const value = sessionStorage.getItem(preferenceKey)
    return value && Object.hasOwn(cycleSources, value) ? value as CycleSource : null
  } catch { return null }
}
export function rememberCycleSource(value: CycleSource) {
  try { sessionStorage.setItem(preferenceKey, value) } catch { /* In-memory selection still applies. */ }
}

type Props = { source: CycleSource | null; setSource: (source: CycleSource) => void; children: ReactNode }
type CycleView = ReturnType<typeof selectCycle> & {
  source: CycleSource
  setSource: Props['setSource']
  error: string
  trainingMessage: string
}
const CycleContext = createContext<CycleView | null>(null)

export function CycleViewProvider({ source, setSource, children }: Props) {
  const { data } = useDemoCase()
  const { sessions, message } = useTrainingRecords()
  const [, refresh] = useState(0)
  useEffect(() => {
    const sync = () => refresh(n => n + 1)
    window.addEventListener('storage', sync)
    window.addEventListener('assessment-cycles-changed', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('assessment-cycles-changed', sync)
    }
  }, [])
  const active = source ?? (data.cycle ? 'fixture' : 'camera')
  const local = active === 'fixture' ? null : readAssessmentCycle(data.profile.id, active)
  const view = selectCycle(active, data, local?.cycle ?? null, sessions)
  return <CycleContext.Provider value={{ ...view, source: active, setSource, error: local?.error ?? '', trainingMessage: message }}>
    {children}
  </CycleContext.Provider>
}

export function useCycleView() {
  const view = useContext(CycleContext)
  if (!view) throw new Error('缺少当前训练周期')
  return view
}
