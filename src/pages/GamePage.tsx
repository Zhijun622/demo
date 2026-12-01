import { readMotorCycles } from '../features/motorAssessment/catalog/assessmentCycle'
import GameStage from '../components/game/GameStage'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { games } from '../navigation'

export default function GamePage() {
  const { gameId } = useParams()
  const [query] = useSearchParams()
  const cycleId = query.get('cycle')
  const assessment = cycleId ? readMotorCycles(query.get('profile') ?? '').find(c => c.id === cycleId && c.preClosedAt && !c.postClosedAt && !c.archivedAt) : undefined
  if (cycleId && !assessment) return <><h1>无法进入该评估周期的训练</h1><Link to="/assessment">返回运动功能评估</Link></>
  if (gameId === 'star-reach' || gameId === 'boat-balance') return <Navigate replace to={'/training/game/' + (gameId === 'star-reach' ? 'rabbit-fruit' : 'penguin-delivery')} />
  const game = games.find(item => item.id === gameId)
  return <><h1>{game?.title ?? '未找到游戏'}</h1>{game ? <GameStage key={game.id+assessment?.id} gameId={game.id} assessment={assessment} /> : <p>请选择已有的训练项目。</p>}<Link to="/training">返回康复训练中心</Link></>
}



