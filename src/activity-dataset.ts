import type { ActivityFixtureCase } from './activity-config.js'

export const ACTIVITY_DATASET_VERSION = 'activity-200-fixture-v1'
export const ACTIVITY_DATASET_COUNT = 200
export const ACTIVITY_DATASET_VALID_COUNT = 160
export const ACTIVITY_DATASET_INVALID_COUNT = 40

export interface ActivityDataset {
  version: string
  count: number
  validCount: number
  invalidCount: number
  cases: ActivityFixtureCase[]
}

function padTwoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function validTimeValue(index: number, variant: number): unknown {
  const year = 2026
  const month = 1 + (index % 12)
  const day = 1 + (index % 28)
  const hour = 8 + (index % 12)
  const minute = (index * 7) % 60
  const second = (index * 13) % 60
  const date = `${year}-${padTwoDigits(month)}-${padTwoDigits(day)}`
  const time = `${padTwoDigits(hour)}:${padTwoDigits(minute)}`

  switch (variant % 8) {
    case 0:
      return `${date} ${time}`
    case 1:
      return `${date}T${time}`
    case 2:
      return `${date}T${time}:${padTwoDigits(second)}`
    case 3:
      return `${year}/${padTwoDigits(month)}/${padTwoDigits(day)} ${time}:${padTwoDigits(second)}`
    case 4:
      return `${year}.${padTwoDigits(month)}.${padTwoDigits(day)} ${time}`
    case 5:
      return `${year}年${month}月${day}日 ${time}`
    case 6:
      return new Date(year, month - 1, day, hour, minute, second)
    default:
      return `${date}T${time}:${padTwoDigits(second)}+08:00`
  }
}

function validStrengthValue(index: number, variant: number): unknown {
  switch (variant % 6) {
    case 0:
      return 1200 + index * 37
    case 1:
      return String(1200 + index * 37)
    case 2:
      return groupThousands(String(1200 + index * 37))
    case 3: {
      const decimal = (1200 + index * 12.5 + (index % 3) * 0.25).toFixed(2)
      const [integerPart, fractionalPart] = decimal.split('.')
      return `${groupThousands(integerPart ?? '0')}.${fractionalPart ?? '00'}`
    }
    case 4:
      return groupThousands(String(1200 + index * 37)).replace(/,/g, '，')
    default:
      return (1200 + index * 0.5).toFixed(2)
  }
}

export function createActivityDataset(): ActivityDataset {
  const cases: ActivityFixtureCase[] = []

  cases.push({
    id: 'ACT-0001',
    category: 'key-format-regression',
    payload: {
      orderNo: 'ACT-0001',
      title: '千分位力度与时分开团时间',
      channel: 'web',
      startTime: '2026-12-12 08:30',
      strength: '1,200',
    },
    expectedOk: true,
    expectedFields: [],
  })

  for (let index = 0; index < ACTIVITY_DATASET_VALID_COUNT - 1; index += 1) {
    const sequence = index + 2
    cases.push({
      id: `ACT-${String(sequence).padStart(4, '0')}`,
      category: 'formatted-accepted',
      payload: {
        orderNo: `ACT-${String(sequence).padStart(4, '0')}`,
        channel: ['web', 'admin', 'scheduler'][index % 3],
        startTime: validTimeValue(index, index % 8),
        strength: validStrengthValue(index, index % 6),
      },
      expectedOk: true,
      expectedFields: [],
    })
  }

  const goodTime = '2026-12-12 08:30'
  const goodStrength = '1,200'
  let invalidSequence = 1

  const addInvalid = (
    category: string,
    payload: Record<string, unknown>,
    expectedFields: ActivityFixtureCase['expectedFields']
  ): void => {
    cases.push({
      id: `BAD-${String(invalidSequence).padStart(3, '0')}`,
      category,
      payload,
      expectedOk: false,
      expectedFields,
    })
    invalidSequence += 1
  }

  const blankBothPayloads: Array<Record<string, unknown>> = [
    { startTime: '', strength: '' },
    { startTime: null, strength: null },
    { startTime: '   ', strength: '\t\n' },
    { startTime: '', strength: null },
    { startTime: null, strength: '' },
    { startTime: ' ', strength: ' ' },
    { startTime: '', strength: '  ' },
    { startTime: null, strength: '   ' },
    { startTime: '\n', strength: '' },
    { startTime: '', strength: null },
  ]
  for (const payload of blankBothPayloads) {
    addInvalid('both-fields-empty', payload, ['startTime', 'strength'])
  }

  const invalidTimePayloads: Array<Record<string, unknown>> = [
    { startTime: '明天早上八点半', strength: goodStrength },
    { startTime: '2026-13-01 08:30', strength: goodStrength },
    { startTime: '2026-12-32 08:30', strength: goodStrength },
    { startTime: '2026-02-30 08:30', strength: goodStrength },
    { startTime: '2026-12-12 25:30', strength: goodStrength },
    { startTime: '2026-12-12 08:60', strength: goodStrength },
    { startTime: '2026-12-12 08:30:61', strength: goodStrength },
    { startTime: 'not-a-date', strength: goodStrength },
    { startTime: new Date('invalid-date'), strength: goodStrength },
    { startTime: Number.POSITIVE_INFINITY, strength: goodStrength },
  ]
  for (const payload of invalidTimePayloads) {
    addInvalid('invalid-start-time', payload, ['startTime'])
  }

  const invalidStrengthPayloads: Array<Record<string, unknown>> = [
    { startTime: goodTime, strength: '一千二百' },
    { startTime: goodTime, strength: '12a' },
    { startTime: goodTime, strength: '1,23' },
    { startTime: goodTime, strength: '1,,200' },
    { startTime: goodTime, strength: 'abc' },
    { startTime: goodTime, strength: true },
    { startTime: goodTime, strength: Number.NaN },
    { startTime: goodTime, strength: Number.POSITIVE_INFINITY },
    { startTime: goodTime, strength: { value: 1200 } },
    { startTime: goodTime, strength: [1200] },
  ]
  for (const payload of invalidStrengthPayloads) {
    addInvalid('invalid-strength', payload, ['strength'])
  }

  const missingOnePayloads: Array<Record<string, unknown>> = [
    { strength: goodStrength },
    { startTime: goodTime },
    { startTime: null, strength: goodStrength },
    { startTime: '', strength: goodStrength },
    { startTime: '  ', strength: goodStrength },
    { startTime: goodTime, strength: null },
    { startTime: goodTime, strength: '' },
    { startTime: goodTime, strength: '   ' },
    { startTime: goodTime, strength: undefined },
    { startTime: undefined, strength: goodStrength },
  ]
  for (const payload of missingOnePayloads) {
    const expectedFields: ActivityFixtureCase['expectedFields'] =
      'startTime' in payload && isBlankFixtureValue(payload.startTime)
        ? ['startTime']
        : 'strength' in payload && isBlankFixtureValue(payload.strength)
          ? ['strength']
          : ['startTime']
    addInvalid('missing-one-field', payload, expectedFields)
  }

  const validCount = cases.filter((item) => item.expectedOk).length
  const invalidCount = cases.length - validCount

  return {
    version: ACTIVITY_DATASET_VERSION,
    count: cases.length,
    validCount,
    invalidCount,
    cases,
  }
}

function isBlankFixtureValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  )
}
