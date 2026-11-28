import type { TrainingEngine } from '../../features/training/trainingEngine'

export function drawBoatBalance(context: CanvasRenderingContext2D, engine: TrainingEngine) {
  const { width, height } = context.canvas
  const targetX = (engine.boatTarget + 1) / 2 * width
  context.fillStyle = '#f8c654'
  context.beginPath(); context.arc(targetX, height * 0.6, width * 0.06, 0, Math.PI * 2); context.fill()
  context.strokeStyle = '#497f8c'; context.lineWidth = 3
  context.beginPath(); context.moveTo(0, height * 0.72); context.lineTo(width, height * 0.72); context.stroke()
  if (engine.boat === null) return
  const x = (engine.boat + 1) / 2 * width
  context.fillStyle = '#fff'
  context.beginPath(); context.moveTo(x - 28, height * 0.68); context.lineTo(x + 28, height * 0.68)
  context.lineTo(x + 16, height * 0.74); context.lineTo(x - 16, height * 0.74); context.closePath(); context.fill()
  context.beginPath(); context.moveTo(x, height * 0.66); context.lineTo(x, height * 0.48); context.lineTo(x + 24, height * 0.64); context.closePath(); context.fill()
}
