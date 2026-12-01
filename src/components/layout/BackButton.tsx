import { createContext, useContext } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

export const AppHistory = createContext<Set<number>>(new Set())

export function useAppBack(fallback: string) {
  const visited = useContext(AppHistory)
  const navigate = useNavigate()
  return () => {
    const index = window.history.state?.idx
    if (typeof index === 'number' && visited.has(index - 1)) navigate(-1)
    else navigate(fallback, { replace: true })
  }
}

export function PageBack() {
  const { pathname } = useLocation()
  const back = useAppBack(pathname.startsWith('/training/game/') ? '/training' : pathname.startsWith('/assessment/') ? '/assessment' : '/')
  if (['/', '/assessment', '/motor-assessment', '/report'].includes(pathname)) return null
  return <button type="button" className="app-back" aria-label="返回上一页" title="返回上一页" onClick={back}><ChevronLeft aria-hidden /></button>
}

