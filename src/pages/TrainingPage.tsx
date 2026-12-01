import { Link, useSearchParams } from 'react-router-dom'
import { games } from '../navigation'
import TrainingHistory from '../components/TrainingHistory'
import { demoNotice } from '../data/demoProfile'

export default function TrainingPage() {
  const [query] = useSearchParams()
  const assessmentQuery = query.has('cycle') ? '?' + query.toString() : ''
  return <><h1>康复训练中心</h1><div className="game-grid">{games.map(game => {
    const rabbit = game.id === 'rabbit-fruit'
    return <article key={game.id}>
      <div className={'story-card '+(rabbit?'orchard':'snow')} aria-hidden><span>{rabbit?'🐇':'🐧'}</span><i/><span>{rabbit?'🍎':'⭐'}</span></div>
      <h2>{game.title}</h2><p>{rabbit?'坐稳后，用所选侧手腕控制小手，触碰水果。':'坐稳后，轻轻侧移去收集星星，再回到中央的小窝。'}</p>
      <p>{rabbit?'正面拍摄双肩及所选侧肘、腕。':'正面拍摄双肩和双髋，可选择单侧训练。'} 建议先体验 1 回合。</p>
      <Link to={'/training/game/'+game.id+assessmentQuery}>开始训练 · {game.title}</Link>
    </article>
  })}</div><p className="notice">{demoNotice}</p><TrainingHistory /></>
}
