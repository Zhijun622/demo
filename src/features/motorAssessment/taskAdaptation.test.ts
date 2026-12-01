import { describe, expect, it } from 'vitest'
import type { GmfcsLevel, MotorAssessmentProfile, MotorTaskSetup } from '../../types/motorAssessment'
import { motorSafetyPrompts } from './safetyPrompts'
import { getMotorTaskEligibility } from './taskAdaptation'

const mobile: MotorTaskSetup = { posture: 'mobile', aids: [], posturalSupport: 'none', physicalAssistance: 'none', supervision: 'adult_present' }
const seated: MotorTaskSetup = {
  ...mobile, posture: 'seated', aids: ['适配座椅'], posturalSupport: 'seating',
}
const standing: MotorTaskSetup = {
  ...mobile, posture: 'standing', aids: ['站立支撑'], posturalSupport: 'standing', supervision: 'professional_present',
}
const reviewedAt = '2026-11-29'

function profile(level: GmfcsLevel, taskReviews: MotorAssessmentProfile['taskReviews'] = {}): MotorAssessmentProfile {
  return { profileId: 'test-profile', gmfcs: { status: 'professional_recorded', level, recordedAt: reviewedAt }, taskReviews }
}

describe('motor assessment task adaptation', () => {
  it('requires the professional entry of GMFCS, even with a reviewed task', () => {
    const assessmentProfile: MotorAssessmentProfile = {
      ...profile('I', { walk_10m: { decision: 'approved', reviewedAt, setup: mobile } }),
      gmfcs: { status: 'unrecorded' },
    }
    expect(getMotorTaskEligibility(assessmentProfile, 'walk_10m').status).toBe('needs_review')
  })

  it.each(['I', 'II'] as const)('requires individual approval at GMFCS %s', level => {
    expect(getMotorTaskEligibility(profile(level), 'tug').status).toBe('needs_review')
    expect(getMotorTaskEligibility(profile(level, { tug: { decision: 'approved', reviewedAt, setup: mobile } }), 'tug'))
      .toEqual({ status: 'eligible', priority: 'primary', setup: mobile })
  })

  it('preserves GMFCS III assistive devices and hands-on support', () => {
    const setup = { ...mobile, aids: ['助行器'], posturalSupport: 'mobility', physicalAssistance: 'continuous' } as const
    expect(getMotorTaskEligibility(profile('III', { walk_side: { decision: 'approved', reviewedAt, setup } }), 'walk_side'))
      .toEqual({ status: 'eligible', priority: 'primary', setup })
  })

  it('respects a professional review that rules out a task', () => {
    const assessmentProfile = profile('III', { obstacle_course: { decision: 'not_applicable', reviewedAt, reason: '本次布置不适合' } })
    expect(getMotorTaskEligibility(assessmentProfile, 'obstacle_course'))
      .toEqual({ status: 'not_applicable', reason: '本次布置不适合' })
  })

  it.each(['IV', 'V'] as const)('keeps walk tasks outside V1 scope for GMFCS %s', level => {
    const assessmentProfile = profile(level, { walk_10m: { decision: 'approved', reviewedAt, setup: mobile } })
    expect(getMotorTaskEligibility(assessmentProfile, 'walk_10m').status).toBe('not_applicable')
  })

  it.each(['IV', 'V'] as const)('allows individually reviewed supported seated tasks for GMFCS %s', level => {
    const assessmentProfile = profile(level, { supported_seated_engagement: { decision: 'approved', reviewedAt, setup: seated } })
    expect(getMotorTaskEligibility(assessmentProfile, 'supported_seated_engagement'))
      .toEqual({ status: 'eligible', priority: 'primary', setup: seated })
  })

  it('allows only supported standing at IV and keeps standing out of V', () => {
    const review = { stand_quiet: { decision: 'approved', reviewedAt, setup: standing } } as const
    expect(getMotorTaskEligibility(profile('IV', review), 'stand_quiet'))
      .toEqual({ status: 'eligible', priority: 'secondary', setup: standing })
    expect(getMotorTaskEligibility(profile('V', review), 'stand_quiet').status).toBe('not_applicable')
    const withoutSupport: MotorTaskSetup = { ...standing, posturalSupport: 'none', aids: [] }
    expect(getMotorTaskEligibility(profile('IV', { stand_quiet: { ...review.stand_quiet, setup: withoutSupport } }), 'stand_quiet').status)
      .toBe('needs_review')
  })

  it('requires the approved posture and an explicit support for GMFCS V', () => {
    const wrongPosture = profile('V', { seated_reach_forward: { decision: 'approved', reviewedAt, setup: standing } })
    const missingSupport = profile('V', { seated_reach_forward: { decision: 'approved', reviewedAt, setup: { ...seated, aids: [] } } })
    expect(getMotorTaskEligibility(wrongPosture, 'seated_reach_forward').status).toBe('needs_review')
    expect(getMotorTaskEligibility(missingSupport, 'seated_reach_forward').status).toBe('needs_review')
  })

  it('defines six distinct safety prompts independent of motor metric IDs', () => {
    const prompts = Object.values(motorSafetyPrompts)
    expect(prompts.map(prompt => prompt.id)).toEqual(['S01', 'S02', 'S03', 'S04', 'S05', 'S06'])
    expect(prompts.every(prompt => prompt.trigger.length > 0)).toBe(true)
  })
})
