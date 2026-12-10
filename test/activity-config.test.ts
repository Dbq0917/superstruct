import { describe, expect, it } from 'vitest'
import {
  createActivityDataset,
  createActivityDraftStore,
  publishActivity,
  pushScheduledActivity,
  runActivityParity,
  saveDraftActivity,
  parseActivityStrength,
  parseActivityTime,
} from '../src'

const keyOrder = {
  id: 'ACT-0001',
  startTime: '2026-12-12 08:30',
  strength: '1,200',
}

const routeValidators = [
  saveDraftActivity,
  publishActivity,
  pushScheduledActivity,
] as const

describe('activity configuration shared validation', () => {
  it('accepts the two formats that split the old routes', () => {
    for (const validate of routeValidators) {
      const result = validate(keyOrder)
      expect(result.ok, JSON.stringify(result.issues, null, 2)).toBe(true)
      expect(result.value?.startTime).toBe('2026-12-12 08:30:00')
      expect(result.value?.strength).toBe(1200)
      expect(result.value?.startAt).toBe(
        new Date(2026, 11, 12, 8, 30).getTime()
      )
    }
  })

  it('accepts Chinese spreadsheet column aliases and preserves the original cells', () => {
    const chineseOrder = {
      id: 'CN-0001',
      开团时间: '2026-12-12 08:30',
      力度: '1,200',
    }

    for (const validate of routeValidators) {
      const result = validate(chineseOrder)
      expect(result.ok, JSON.stringify(result.issues, null, 2)).toBe(true)
      expect(result.value?.startTime).toBe('2026-12-12 08:30:00')
      expect(result.value?.strength).toBe(1200)
      expect(result.value?.['开团时间']).toBe('2026-12-12 08:30')
      expect(result.value?.['力度']).toBe('1,200')
    }

    const invalidChinese = publishActivity({
      开团时间: '2026-13-01 08:30',
      力度: '1,23',
    })
    expect(invalidChinese.ok).toBe(false)
    expect(invalidChinese.issues.map((issue) => issue.field)).toEqual([
      'startTime',
      'strength',
    ])
    expect(invalidChinese.issues[0]?.sourceField).toBe('开团时间')
    expect(invalidChinese.issues[1]?.sourceField).toBe('力度')
  })

  it.each([
    [
      'ISO minute string',
      { startTime: '2026-12-12T08:30', strength: '1200' },
      '2026-12-12 08:30:00',
      1200,
    ],
    [
      'ISO seconds with zone',
      { startTime: '2026-12-12T08:30:00+08:00', strength: '1,200.50' },
      '2026-12-12 08:30:00',
      1200.5,
    ],
    [
      'slash date',
      { startTime: '2026/12/12 08:30:00', strength: '12,000' },
      '2026-12-12 08:30:00',
      12000,
    ],
    [
      'dot date and Chinese separator',
      { startTime: '2026.12.12 08:30', strength: '12，000' },
      '2026-12-12 08:30:00',
      12000,
    ],
    [
      'Chinese date',
      { startTime: '2026年12月12日 08:30', strength: 1200 },
      '2026-12-12 08:30:00',
      1200,
    ],
    [
      'Date object from an old draft',
      { startTime: new Date(2026, 11, 12, 8, 30), strength: 1200 },
      '2026-12-12 08:30:00',
      1200,
    ],
    [
      'plain numeric string',
      { startTime: '2026-12-12', strength: '1200.25' },
      '2026-12-12 00:00:00',
      1200.25,
    ],
  ])(
    'accepts %s through every route',
    (_name, order, canonicalTime, canonicalStrength) => {
      for (const validate of routeValidators) {
        const result = validate(order)
        expect(result.ok, JSON.stringify(result.issues, null, 2)).toBe(true)
        expect(result.value?.startTime).toBe(canonicalTime)
        expect(result.value?.strength).toBe(canonicalStrength)
      }
    }
  )

  it('parses standard thousands grouping without changing the numeric value', () => {
    expect(parseActivityStrength('1,200')).toStrictEqual({
      ok: true,
      value: 1200,
    })
    expect(parseActivityStrength('12,000.50')).toStrictEqual({
      ok: true,
      value: 12000.5,
    })
    expect(parseActivityStrength('12，000')).toStrictEqual({
      ok: true,
      value: 12000,
    })
    expect(parseActivityStrength(1200)).toStrictEqual({ ok: true, value: 1200 })
  })

  it('rejects both empty cells with one precise issue per cell on every route', () => {
    const emptyOrder = { startTime: '   ', strength: '' }
    for (const validate of routeValidators) {
      const result = validate(emptyOrder)
      expect(result.ok).toBe(false)
      expect(result.value).toBeUndefined()
      expect(result.issues.map((issue) => issue.field).sort()).toEqual([
        'startTime',
        'strength',
      ])
      expect(
        result.issues.find((issue) => issue.field === 'startTime')?.message
      ).toContain('开团时间不能为空')
      expect(
        result.issues.find((issue) => issue.field === 'strength')?.message
      ).toContain('活动力度不能为空')
    }
  })

  it('points to the exact invalid cell and explains the parsing problem', () => {
    const badTime = publishActivity({
      startTime: '2026-13-01 08:30',
      strength: '1,200',
    })
    expect(badTime.ok).toBe(false)
    expect(badTime.issues).toHaveLength(1)
    expect(badTime.issues[0]?.field).toBe('startTime')
    expect(badTime.issues[0]?.code).toBe('invalid_time_value')
    expect(badTime.issues[0]?.path).toEqual(['startTime'])
    expect(badTime.issues[0]?.message).toContain('越界')

    const badStrength = pushScheduledActivity({
      startTime: '2026-12-12 08:30',
      strength: '1,23',
    })
    expect(badStrength.ok).toBe(false)
    expect(badStrength.issues[0]?.field).toBe('strength')
    expect(badStrength.issues[0]?.code).toBe('invalid_number_format')
    expect(badStrength.issues[0]?.value).toBe('1,23')
    expect(badStrength.issues[0]?.message).toContain('千分位')

    const bothWrong = saveDraftActivity({
      startTime: '明天八点',
      strength: '一千二百',
    })
    expect(bothWrong.issues.map((issue) => issue.field)).toEqual([
      'startTime',
      'strength',
    ])
    expect(bothWrong.issues[0]?.message).toContain('开团时间格式无法识别')
    expect(bothWrong.issues[1]?.message).toContain('活动力度不是有效数字')
  })

  it('keeps the source order and frozen input untouched', () => {
    const source = { ...keyOrder }
    const snapshot = JSON.stringify(source)
    Object.freeze(source)

    for (const validate of routeValidators) {
      expect(() => validate(source)).not.toThrow()
    }
    expect(JSON.stringify(source)).toBe(snapshot)
  })

  it('uses the same draft store for save and scheduled replay', () => {
    const store = createActivityDraftStore()
    const saved = store.save(keyOrder)
    expect(saved.ok).toBe(true)
    expect(saved.draftId).toBe('ACT-0001')
    expect(store.size()).toBe(1)

    const pushed = store.push('ACT-0001')
    expect(pushed.route).toBe('scheduled')
    expect(pushed.ok).toBe(true)
    expect(pushed.value?.startTime).toBe('2026-12-12 08:30:00')
    expect(pushed.value?.strength).toBe(1200)

    const legacyDraft = pushScheduledActivity({
      id: 'LEGACY-DATE-DRAFT',
      startTime: new Date(2026, 11, 12, 8, 30),
      strength: 1200,
    })
    expect(legacyDraft.ok).toBe(true)

    const missing = store.push('DOES-NOT-EXIST')
    expect(missing.ok).toBe(false)
    expect(missing.issues[0]?.code).toBe('draft_not_found')
  })

  it('makes all 200 fixture cases agree across draft, publish, and scheduled routes', () => {
    const dataset = createActivityDataset()
    expect(dataset.count).toBe(200)
    expect(dataset.validCount).toBe(160)
    expect(dataset.invalidCount).toBe(40)

    const report = runActivityParity(dataset.cases)
    expect(report.consistent).toBe(true)
    expect(report.mismatches).toEqual([])
    expect(report.expectationMismatches).toEqual([])
    expect(report.total).toBe(200)
    expect(report.routes.draft.acceptedCount).toBe(160)
    expect(report.routes.draft.rejectedCount).toBe(40)
    expect(report.routes.publish.acceptedCount).toBe(160)
    expect(report.routes.publish.rejectedCount).toBe(40)
    expect(report.routes.scheduled.acceptedCount).toBe(160)
    expect(report.routes.scheduled.rejectedCount).toBe(40)
    expect(report.conclusionDigest).toMatch(/^[0-9a-f]{8}$/)
  })

  it('runs each 200-record route pass inside the 50 millisecond budget', () => {
    const report = runActivityParity(createActivityDataset().cases)
    expect(report.budgetPassed).toBe(true)
    expect(report.maxRouteElapsedMs).toBeLessThan(50)
    for (const route of ['draft', 'publish', 'scheduled'] as const) {
      expect(report.routeElapsedMs[route]).toBeLessThan(50)
    }
  })

  it('accepts a standalone JSON order through the shared time parser', () => {
    const parsed = parseActivityTime('2026-12-12 08:30')
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.value.canonical).toBe('2026-12-12 08:30:00')
      expect(parsed.value.parts).toMatchObject({
        year: 2026,
        month: 12,
        day: 12,
        hour: 8,
        minute: 30,
        second: 0,
      })
    }
  })
})
