import { createContext, useContext } from 'react'
import type { DemoCase } from '../services/storage/storageService'

export const DemoContext = createContext<{ data: DemoCase; load: () => void; reset: () => void } | null>(null)
export function useDemoCase() {
  const value = useContext(DemoContext)
  if (!value) throw new Error('缺少演示案例上下文')
  return value
}
