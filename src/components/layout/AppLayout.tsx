import AppRoutes from '../../router'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

export default function AppLayout({ message }: { message: string }) {
  return <><Topbar /><div className="shell"><Sidebar /><main>
    {message && <p role="status">{message}</p>}
    <AppRoutes />
  </main></div></>
}
