import {useEffect,useRef} from 'react'
import {useLocation} from 'react-router-dom'
import {AppHistory,PageBack} from './BackButton'
import AppRoutes from '../../router'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

export default function AppLayout({ message }: { message: string }) {
  const location = useLocation()
  const visited = useRef(new Set<number>())
  useEffect(()=>{const index=window.history.state?.idx;if(typeof index==='number')visited.current.add(index)},[location.key])
  return <AppHistory.Provider value={visited.current}><Topbar /><div className="shell"><Sidebar /><main>
    {message && <p role="status">{message}</p>}
    <PageBack />
    <AppRoutes />
  </main></div></AppHistory.Provider>
}
