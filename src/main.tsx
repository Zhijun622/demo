import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import App from './App'
import './styles/global.css'
import './styles/pages.css'

const Router = import.meta.env.MODE === 'github-pages' ? HashRouter : BrowserRouter
createRoot(document.getElementById('root')!).render(<Router><App /></Router>)
