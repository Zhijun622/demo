import type { GuidedTraining } from '../../features/training/guidedTraining'
import { clamp } from '../../utils/math'
import type { Point2D } from '../../types/pose'
import { penguinTuning } from '../../games/penguinDelivery/penguinMotion'
import { penguinExampleFrame } from '../guidance/actionGuide'

type Brush = CanvasRenderingContext2D
const point = (x: number, y: number) => ({ x, y })
function blend(a: Point2D, b: Point2D, t: number) {
  t = Math.max(0, Math.min(1, t))
  return point(a.x + (b.x-a.x)*t, a.y + (b.y-a.y)*t)
}
function oval(c: Brush, p: Point2D, w: number, h: number, color: string) {
  c.beginPath(); c.ellipse(p.x*640, p.y*480, w, h, 0, 0, Math.PI*2); c.fillStyle=color; c.fill()
}
function icon(c: Brush, text: string, p: Point2D, size: number) {
  c.font = size + 'px "Segoe UI Emoji", sans-serif'
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text,p.x*640,p.y*480)
}
function guide(c: Brush, a: Point2D, b: Point2D) {
  const dx=(b.x-a.x)*640, dy=(b.y-a.y)*480, length=Math.hypot(dx,dy)
  if (length<24) return
  c.save(); c.translate(a.x*640,a.y*480); c.rotate(Math.atan2(dy,dx))
  c.strokeStyle='#345e51'; c.lineWidth=4; c.lineCap='round'; c.setLineDash([5,10])
  c.beginPath(); c.moveTo(0,0); c.lineTo(length,0); c.stroke()
  c.setLineDash([]); c.translate(length*0.62,0); c.fillStyle='#28564a'
  c.beginPath(); c.moveTo(-14,-6); c.lineTo(0,-6); c.lineTo(0,-15); c.lineTo(20,0); c.lineTo(0,15); c.lineTo(0,6); c.lineTo(-14,6); c.closePath(); c.fill(); c.restore()
}
function halo(c: Brush, p: Point2D, radius: number, time: number) {
  oval(c,p,radius+6+3*Math.sin(time/240),radius*.75+5,'#fff4ad')
}
function apple(c: Brush,p: Point2D,size: number) {
  oval(c,p,size,size*.78,'#ce453e')
  oval(c,point(p.x+size/1700,p.y-size/650),size*.36,size*.14,'#416f37')
  oval(c,point(p.x-size/1900,p.y-size/2200),size*.12,size*.15,'#ffb1a3')
}

function drawPenguinHome(c: Brush, x: number, y: number) {
  c.save()
  c.translate(x * 640, y * 480)
  c.beginPath()
  c.ellipse(0, 0, 59.4, 68, 0, Math.PI, 2 * Math.PI)
  c.closePath()
  c.fillStyle = '#e2f7ff'
  c.fill()
  c.strokeStyle = '#4c94ae'
  c.lineWidth = 3
  c.stroke()
  c.beginPath()
  c.ellipse(0, 0, 27, 46, 0, Math.PI, 2 * Math.PI)
  c.fillStyle = '#28536a'
  c.fill()
  c.restore()
}

function penguinZone(c: Brush, x: number, radius: number, active: boolean) {
  oval(c, point(x, .81), radius * 640, 9, active ? '#f4ce68' : '#bbdbe7')
}
export function drawGame(c: Brush, game: GuidedTraining, simulated: boolean) {
  const rabbit=game.isRabbit, time=game.playTime+game.exampleTime
  const gradient=c.createLinearGradient(0,0,0,480)
  gradient.addColorStop(0,rabbit?'#f8e6b9':'#c5e5f1'); gradient.addColorStop(1,rabbit?'#fffae7':'#f3fbff')
  c.fillStyle=gradient; c.fillRect(0,0,640,480)
  oval(c,point(.18,1.04),430,118,rabbit?'#d1e4ad':'#cee5ef')
  oval(c,point(.9,1.04),370,142,rabbit?'#b4d39c':'#aacfdc')
  if (game.phase==='calibration') {
    if (!rabbit) {
      drawPenguinHome(c, .5, .79)
      penguinZone(c, .5, game.penguinOptions.centerRadius, true)
    }
    icon(c, rabbit ? '🐇' : '🐧', point(.5, rabbit ? .56 : .69), rabbit ? 96 : 120)
    if (rabbit) icon(c,'🪑',point(.5,.78),52)
  } else if (rabbit) {
    const example=game.phase==='example'
    const t=game.exampleProgress
    const target=game.rabbit.target, basket=point(.83,.84), start=point(.24,.76)
    const tracked=game.rabbit.cursor
    const cursor=example ? blend(start,target,t/.6)
      : tracked ? point(clamp(tracked.x,.035,.965),clamp(tracked.y,.045,.955)) : start
    const reward=example?t>.63:game.rabbit.phase==='REWARD'
    const drop=example?(t-.63)/.3:1-(game.rabbit.cooldownUntil-game.playTime)/game.rabbitOptions.cooldownMs
    icon(c,'🐇',point(.13,.85),72); icon(c,'🧺',basket,66)
    if (!reward) {
      guide(c,cursor,target); halo(c,target,game.settings.radius*640,time)
      apple(c,target,game.settings.radius*600)
      if (!example && game.rabbit.holdStart !== null) {
        const progress=Math.min(1,(game.playTime-game.rabbit.holdStart)/game.settings.dwell)
        c.beginPath(); c.strokeStyle='#287459'; c.lineWidth=6
        c.arc(target.x*640,target.y*480,game.settings.radius*640+5,-Math.PI/2,-Math.PI/2+progress*2*Math.PI); c.stroke()
      }
    } else { apple(c,blend(target,basket,drop),30); icon(c,'✨',basket,48) }
    icon(c,'🖐️',cursor,46)
  } else {
    const nest=point(.5,.71), star=point(game.goalX,.51)
    const example=game.phase==='example'
    const frame=penguinExampleFrame(game.exampleProgress,game.returnExampleOnly)
    const returning=example ? frame.returning : game.returning
    const actorX=example ? blend(nest,star,frame.amount).x
      : game.penguin.position
    const actor=point(actorX,.71)
    const guidance = game.penguinGuidance
    const targetingStar = example ? !returning : guidance.star
    const destination = targetingStar ? star : nest
    const radius = targetingStar ? game.penguinOptions.targetRadius : game.penguinOptions.centerRadius
    const near = Math.abs(destination.x-actorX) <= radius * penguinTuning.approachScale
    drawPenguinHome(c, .5, .79)
    penguinZone(c, .5, game.penguinOptions.centerRadius, !targetingStar && near)
    if (targetingStar && !(example && frame.collected)) {
      penguinZone(c, star.x, radius, near)
      if (near) halo(c,star,radius*640,time)
      icon(c,'⭐',star,70.2)
    }
    if ((example ? !frame.home && frame.amount < 1 : guidance.direction !== 'hold') && !game.paused && !game.lost)
      guide(c,actor,destination)
    icon(c,'🐧',actor,92.5)
    if (example ? frame.collected && !frame.home : returning) icon(c,'⭐',point(actor.x+.015,.57),34)
    if (example && (frame.home || (frame.collected && !frame.returning)) || game.penguin.phase==='ROUND_COMPLETE')
      icon(c,'✨',frame.home || !example ? nest : star,60)
  }
  c.textAlign='left'; c.textBaseline='top'; c.font='bold 19px sans-serif'; c.fillStyle='#23483c'
  c.fillText(simulated?'模拟输入 · 演示数据':'摄像头输入',18,16)
  if (game.lost || game.paused) {
    c.fillStyle='rgba(250,251,244,.84)'; c.fillRect(0,178,640,124)
    icon(c,game.paused?'⏸️':'📷',point(.5,.5),60)
  }
}
