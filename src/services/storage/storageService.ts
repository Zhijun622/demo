import { demoProfile } from '../../data/demoProfile'
import { demoCycle } from '../../data/demoCycle'
import { demoAssessments } from '../../data/demoAssessments'
import { demoSessions } from '../../data/demoSessions'

export const storageKey = 'rehab_demo_case_v1'
export const completeCase = { version: 1, profile: demoProfile, cycle: demoCycle, assessments: demoAssessments, sessions: demoSessions }
export const emptyCase = { version: 1, profile: demoProfile, cycle: null, assessments: [], sessions: [] }
export type DemoCase = Omit<typeof completeCase, 'cycle'> & { cycle: typeof demoCycle | null }

function matchesFixture(value: unknown, fixture: unknown): boolean {
  if (value === fixture) return true
  if (!value || !fixture || typeof value !== 'object' || typeof fixture !== 'object') return false
  if (Array.isArray(value) !== Array.isArray(fixture)) return false
  const fields = Object.entries(fixture)
  const record = value as Record<string, unknown>
  return fields.length === Object.keys(record).length &&
    fields.every(([key, expected]) => Object.hasOwn(record, key) && matchesFixture(record[key], expected))
}

export function readCase(): { data: DemoCase; message: string } {
  let raw: string | null
  try {
    raw = localStorage.getItem(storageKey)
  } catch {
    return { data: emptyCase, message: '无法读取浏览器本地存储。' }
  }
  try {
    if (raw === null) return { data: emptyCase, message: '' }
    // Stage 1 stores only the bundled, immutable fictional case.
    if (matchesFixture(JSON.parse(raw), completeCase)) return { data: completeCase, message: '' }
    return { data: emptyCase, message: '本地案例格式异常。可重新载入演示案例。' }
  } catch {
    return { data: emptyCase, message: '本地案例格式异常。可重新载入演示案例。' }
  }
}

export function writeCase(data: DemoCase) {
  if (data.cycle) localStorage.setItem(storageKey, JSON.stringify(data))
  else localStorage.removeItem(storageKey)
}


