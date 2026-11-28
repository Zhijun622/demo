import { NavLink } from 'react-router-dom'
import { sections } from '../../navigation'

export default function Sidebar() {
  return <nav aria-label="主导航">{sections.map(section =>
    <NavLink key={section.path} end={section.path !== '/training'} to={section.path}>{section.title}</NavLink>
  )}</nav>
}
