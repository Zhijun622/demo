import type { TrainingEngine } from '../../features/training/trainingEngine'

export function drawStarReach(context: CanvasRenderingContext2D, engine: TrainingEngine) {
  const { width, height } = context.canvas
  const x = engine.star.target.x * width
  const y = engine.star.target.y * height
  context.fillStyle = '#f8c654'
  context.beginPath()
  for (let index = 0; index < 10; index++) {
    const angle = -Math.PI / 2 + index * Math.PI / 5
    const radius = index % 2 ? engine.radius * 0.45 : engine.radius
    const px = x + Math.cos(angle) * width * radius
    const py = y + Math.sin(angle) * height * radius
    if (index === 0) context.moveTo(px, py)
    else context.lineTo(px, py)
  }
  context.closePath(); context.fill()
  if (engine.cursor) {
    context.strokeStyle = '#fff'; context.lineWidth = 4
    context.beginPath(); context.arc(engine.cursor.x * width, engine.cursor.y * height, 12, 0, Math.PI * 2); context.stroke()
  }
}
