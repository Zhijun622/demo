import GameStage from '../components/game/GameStage'
import { Link, Navigate, useParams } from 'react-router-dom'
import { games } from '../navigation'

export default function GamePage() {
  const { gameId } = useParams()
  if (gameId === 'star-reach' || gameId === 'boat-balance') return <Navigate replace to={'/training/game/' + (gameId === 'star-reach' ? 'rabbit-fruit' : 'penguin-delivery')} />
  const game = games.find(item => item.id === gameId)
  return <><h1>{game?.title ?? '未找到游戏'}</h1>{game ? <GameStage key={game.id} gameId={game.id} /> : <p>请选择已有的训练项目。</p>}<Link to="/training">返回康复训练中心</Link></>
}



