import { describe, expect, it } from 'vitest'
import { canRecord, cycleProtocol, cycleTraining, phaseReady, type MotorCycle } from './assessmentCycle'
import { catalog } from './demoScoringProfile'
import { consistentWalkingTime, explainChange, explainReading, interpretation, walkingTime } from './metricInterpretation'
import type { Entry } from './reportRecords'
import type { TrainingSession } from '../../../types/training'

const cycle: MotorCycle = { id:'cycle-a', profileId:'profile-a', tasks:['M01'], trainingSource:'demo',
  protocol:cycleProtocol, createdAt:'2026-11-30T08:00:00Z' }
const preClosedAt = '2026-11-30T08:01:00Z'
const training: TrainingSession = { id:'game-a', profileId:cycle.profileId, cycleId:'local-demo',
  motorCycleId:cycle.id, gameId:'rabbit-fruit', source:'demo', durationSeconds:10, totalTargets:1,
  completedTargets:1, successRate:1, score:1, metrics:{}, startTime:'2026-11-30T08:02:00Z', endTime:'2026-11-30T08:02:10Z' }
const row: Entry = { id:'pre-a', cycle:cycle.id, profile:cycle.profileId, source:'local_video', phase:'前测',
  date:preClosedAt, metric:'M01', protocol:cycleProtocol, conditions:'same', status:'已完成',
  grade:'B', marks:[], reading:{value:1}, duration:10, distance:10 }

describe('one assessment lifecycle', () => {
  it('requires frozen tasks, then a linked training before post assessment', () => {
    expect(canRecord(cycle,'M01','前测',[])).toBe(true)
    expect(canRecord(cycle,'M13','前测',[])).toBe(false)
    expect(phaseReady(cycle,[row],'前测')).toBe(true)
    expect(phaseReady(cycle,[{...row, grade:'C', reading:null}],'前测')).toBe(false)
    expect(phaseReady(cycle,[{...row, protocol:undefined}],'前测')).toBe(false)
    const ready = {...cycle,preClosedAt}
    const unrelated: TrainingSession[] = [{...training,profileId:'another'}, {...training,source:'camera'},
      {...training,motorCycleId:undefined}, {...training,startTime:'2026-11-30T08:00:00Z'}, {...training,durationSeconds:0}]
    expect(cycleTraining(ready,unrelated)).toEqual([])
    expect(canRecord(ready,'M01','后测',unrelated)).toBe(false)
    expect(canRecord(ready,'M01','后测',[training])).toBe(true)
    expect(canRecord({...ready,postClosedAt:training.endTime},'M01','后测',[training])).toBe(false)
  })
})

describe('results use metric-specific wording and comparable inputs', () => {
  it.each(catalog)('$id describes the measurement and its limits', card => {
    expect(interpretation[card.id].measure).toBeTruthy()
    expect(interpretation[card.id].boundary).toBeTruthy()
    expect(explainChange(card, row, {...row,reading:{value:.5}})).toContain('减少')
    expect(explainChange(card, row, {...row,conditions:'changed'})).toContain('未能确认一致')
    expect(explainChange(card, row, {...row,grade:'C'})).toContain('可用测量后')
    expect(explainReading(card,{...row,status:'安全中止',reading:null})).toContain('未形成可用测量')
  })
  it('preserves reproducible displayed walking time and detects inconsistent saved evidence', () => {
    const speed = 4.281428571428571
    const start = 1
    const end = start + 10/speed
    const elapsed = end - start
    expect(consistentWalkingTime(start,end,speed,elapsed,10)).toBe(true)
    expect((10/Number(walkingTime(elapsed))).toFixed(2)).toBe(speed.toFixed(2))
    expect(consistentWalkingTime(start,start+2.37,speed,2.37,10)).toBe(false)
  })
})

