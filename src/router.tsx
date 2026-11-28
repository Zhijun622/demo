import { Link, Route, Routes } from 'react-router-dom'
import DashboardPage from './pages/DashboardPage'
import AssessmentPage from './pages/AssessmentPage'
import TrainingPage from './pages/TrainingPage'
import GamePage from './pages/GamePage'
import ReportPage from './pages/ReportPage'
import SettingsPage from './pages/SettingsPage'

export default function AppRoutes() {
  return <Routes>
    <Route path="/" element={<DashboardPage />} />
    <Route path="/assessment" element={<AssessmentPage />} />
    <Route path="/training" element={<TrainingPage />} />
    <Route path="/training/game/:gameId" element={<GamePage />} />
    <Route path="/report" element={<ReportPage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="*" element={<><h1>页面不存在</h1><Link to="/">返回首页</Link></>} />
  </Routes>
}
