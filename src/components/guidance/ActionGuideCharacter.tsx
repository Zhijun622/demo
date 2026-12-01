import { useEffect, useRef, useState } from 'react'
import { clamp } from '../../utils/math'
import { directionSign, ease, type ChildAction } from './actionGuide'

const mix = (from: number, to: number, t: number) => from + (to - from) * t

/** A mirror-view illustration. Its displacement is illustrative, not a tracking threshold. */
export default function ActionGuideCharacter({ action }: { action: ChildAction }) {
  const shift = action.kind === 'shift' ? action.offset : 0
  const x = shift * 25
  const hips = shift * 9
  const selected = action.kind === 'reach' || action.kind === 'sit' ? action.side : undefined
  const arms = (['left', 'right'] as const).map(side => {
    const sign = directionSign(side)
    const reach = action.kind === 'reach' && action.side === side ? action : null
    const shoulder = 160 + 36 * sign + x
    const range = reach ? 72 * reach.range : 0
    const distance = reach ? clamp(side === 'left' ? (.8 - reach.target.x) / .6 : (reach.target.x - .2) / .6, 0, 1) : 0
    const targetX = shoulder + sign * range * distance
    const targetY = reach ? 113 + range * (clamp((reach.target.y - .2) / .6, 0, 1) * 2 - 1) : 171
    const amount = reach?.amount ?? 0
    const handX = mix(160 + 42 * sign + hips, targetX, amount)
    const handY = mix(170, targetY, amount)
    const elbowX = mix(shoulder + 10 * sign, (shoulder + targetX) / 2 + 6 * sign, amount)
    const elbowY = mix(148, (113 + targetY) / 2 + 13, amount)
    return { side, shoulder, elbowX, elbowY, handX, handY, targetX, targetY, reach }
  })
  return <svg className="action-guide-character" viewBox="0 0 320 232" aria-hidden="true"
    data-shift={shift.toFixed(3)} data-action={action.kind} data-hand={selected} data-reach={action.kind === 'reach' ? action.amount.toFixed(3) : undefined}
    data-direction={action.kind === 'shift' ? action.direction : undefined}>
    <rect width="320" height="232" rx="18" fill="#f7ede1" />
    <circle cx="160" cy="108" r="83" fill="#fff8ee" />
    <ellipse cx="159" cy="217" rx="93" ry="8" fill="#e9d7c6" />
    <rect x="108" y="90" width="104" height="87" rx="20" fill="#ad746c" />
    <rect x="117" y="99" width="86" height="67" rx="13" fill="#d8a79c" />
    <path d="M116 172v38m88-38v38" stroke="#794d48" strokeWidth="8" strokeLinecap="round" />
    <rect x="101" y="165" width="118" height="11" rx="5" fill="#975f56" />
    <path d={`M${143 + hips} 157 Q128 171 133 199 M${177 + hips} 157 Q192 171 187 199`} fill="none"
      stroke="#35496f" strokeWidth="25" strokeLinecap="round" />
    <path d="M133 200l-11 7m65-7 11 7" stroke="#fef9ee" strokeWidth="12" strokeLinecap="round" />
    <path d={`M${126 + x} 107 Q${159 + x} 88 ${193 + x} 107 L${190 + hips} 154 Q${160 + hips} 172 ${130 + hips} 154Z`} fill="#228579" />
    <path d={`M${138 + x} 119 Q${160 + x} 112 ${182 + x} 119`} fill="none" stroke="#80d2bf" strokeWidth="4" strokeLinecap="round" />
    <g transform={`translate(${x} 0)`}>
      <circle cx="160" cy="68" r="31" fill="#553630" />
      <circle cx="132" cy="76" r="7" fill="#e8a176" /><circle cx="188" cy="76" r="7" fill="#e8a176" />
      <rect x="150" y="88" width="20" height="17" rx="8" fill="#d99167" />
      <ellipse cx="160" cy="73" rx="26" ry="27" fill="#efb48a" />
      <path d="M135 67q0-31 26-31 22 0 27 27-18 2-26-11-11 13-27 15Z" fill="#553630" />
      <circle cx="150" cy="73" r="2.5" fill="#49332f" /><circle cx="170" cy="73" r="2.5" fill="#49332f" />
      <path d="M153 83q7 8 14 0" fill="none" stroke="#75453c" strokeWidth="2.5" strokeLinecap="round" />
    </g>
    {arms.map(({ side, shoulder, elbowX, elbowY, handX, handY, targetX, targetY, reach }) => <g key={side}>
      <path d={`M${shoulder} 112 Q${elbowX} ${elbowY - 15} ${elbowX} ${elbowY}`}
        fill="none" stroke={selected === side ? '#df722f' : '#228579'} strokeWidth="19" strokeLinecap="round" />
      <path d={`M${elbowX} ${elbowY}L${handX} ${handY}`} fill="none" stroke="#efb48a" strokeWidth="12" strokeLinecap="round" />
      {selected === side && <circle cx={handX} cy={handY} r="11" fill="none" stroke="#b84c1f" strokeWidth="3" />}
      {reach && <g transform={`translate(${targetX + 12 * directionSign(side)} ${targetY - 4})`}>
        <circle r="15" fill="#fff4b7" /><path d="M0-6c-10-6-15 8-5 12h10c10-4 5-18-5-12" fill="#cc4845" />
        <path d="M0-6q0-7 7-8" stroke="#487e48" strokeWidth="2.5" fill="none" />
      </g>}
    </g>)}
  </svg>
}

/** A local animation clock. Large gaps do not skip teaching frames. */
export function useGuidePlayback(duration: number, active: boolean, finish: () => void) {
  const [progress, setProgress] = useState(0)
  const elapsed = useRef(0)
  useEffect(() => {
    if (!active || elapsed.current >= duration) return
    let last: number | null = null
    let request = 0
    const frame = (now: number) => {
      if (last !== null) elapsed.current += Math.min(50, now - last)
      last = now
      const next = clamp(elapsed.current / duration, 0, 1)
      setProgress(next)
      if (next < 1) request = requestAnimationFrame(frame)
      else finish()
    }
    request = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(request)
  }, [active, duration, finish])
  return progress
}
