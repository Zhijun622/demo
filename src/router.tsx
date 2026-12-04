import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import DashboardPage from './pages/DashboardPage'
import TrainingPage from './pages/TrainingPage'
import GamePage from './pages/GamePage'
import SettingsPage from './pages/SettingsPage'
const ReportPage = lazy(() => import('./pages/ReportPage'))
const MotorAssessmentPage = lazy(() => import('./features/motorAssessment/components/MotorAssessmentPage'))
const Phase51PreviewPage = lazy(() => import('./features/motorAssessment/components/Phase51PreviewPage'))

function AssessmentAlias() {
  const {search} = useLocation()
  return <Navigate replace to={'/assessment'+search} />
}

export default function AppRoutes() {
  return <Routes>
    <Route path="/" element={<DashboardPage />} />
    <Route path="/motor-assessment" element={<AssessmentAlias />} />
    <Route path="/assessment" element={<Suspense fallback={<p role="status">正在载入运动评估…</p>}><MotorAssessmentPage /></Suspense>} />
    <Route path="/assessment/phase51-preview" element={<Suspense fallback={<p role="status">正在载入实验预览…</p>}><Phase51PreviewPage /></Suspense>} />
    <Route path="/training" element={<TrainingPage />} />
    <Route path="/training/game/:gameId" element={<GamePage />} />
    <Route path="/report" element={<Navigate replace to="/assessment?view=report" />} />
    <Route path="/assessment/history/legacy" element={<Suspense fallback={<p role="status">正在载入报告…</p>}><ReportPage /></Suspense>} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="*" element={<><h1>页面不存在</h1><Link to="/">返回首页</Link></>} />
  </Routes>
}
