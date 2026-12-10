import type { Failure } from './error.js'
import { Struct } from './struct.js'
import { type } from './structs/types.js'

export const ACTIVITY_CONFIG_VERSION = 'activity-config-v1'
export const ACTIVITY_ROUTE_NAMES = ['draft', 'publish', 'scheduled'] as const
export const ACTIVITY_PERFORMANCE_BUDGET_MS = 50

export type ActivityRouteName = (typeof ACTIVITY_ROUTE_NAMES)[number]
export type ActivityFieldName = 'startTime' | 'strength'

export const ACTIVITY_FIELD_LABELS: Record<string, string> = {
  startTime: '开团时间',
  strength: '活动力度',
  root: '活动单',
}

const START_TIME_ALIASES: readonly string[] = [
  'startTime',
  'start_time',
  'startAt',
  'start_at',
  'openTime',
  'open_time',
  'openGroupTime',
  'groupStartTime',
  'groupStartAt',
  'activityStartTime',
  'beginTime',
  '开团时间',
  '开团开始时间',
  '活动开始时间',
  '开始时间',
]

const STRENGTH_ALIASES: readonly string[] = [
  'strength',
  'strengthValue',
  'activityStrength',
  'promotionStrength',
  'discountStrength',
  'discountAmount',
  'discount',
  'amount',
  'benefitAmount',
  'subsidyAmount',
  '力度',
  '活动力度',
  '优惠力度',
  '折扣力度',
  '优惠金额',
  '补贴金额',
]

type ActivitySourceFields = Partial<Record<ActivityFieldName, string>>

export interface ResolvedActivityInput {
  input: unknown
  sourceFields: ActivitySourceFields
}

export function resolveActivityInput(input: unknown): ResolvedActivityInput {
  if (!isRecord(input)) {
    return { input, sourceFields: {} }
  }

  const resolved: Record<string, unknown> = { ...input }
  const sourceFields: ActivitySourceFields = {}

  for (const field of ['startTime', 'strength'] as const) {
    if (Object.prototype.hasOwnProperty.call(resolved, field)) {
      sourceFields[field] = field
      continue
    }

    const aliases =
      field === 'startTime' ? START_TIME_ALIASES : STRENGTH_ALIASES
    const sourceField = aliases.find((alias) =>
      Object.prototype.hasOwnProperty.call(resolved, alias)
    )
    if (sourceField) {
      resolved[field] = resolved[sourceField]
      sourceFields[field] = sourceField
    }
  }

  return { input: resolved, sourceFields }
}

export interface ActivityFieldIssue {
  field: string
  sourceField?: string
  label: string
  code: string
  message: string
  path: Array<string | number>
  value: unknown
}

export interface NormalizedActivityConfig {
  startTime: string
  startAt: number
  strength: number
  [key: string]: unknown
}

export interface ActivityValidationResult {
  ok: boolean
  issues: ActivityFieldIssue[]
  value: NormalizedActivityConfig | undefined
}

export interface ActivityRouteResult extends ActivityValidationResult {
  route: ActivityRouteName
}

export interface ActivityFixtureCase {
  id: string
  category: string
  payload: Record<string, unknown>
  expectedOk: boolean
  expectedFields: ActivityFieldName[]
}

interface TimeParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

type TimeParseResult =
  | { ok: true; value: { canonical: string; epoch: number; parts: TimeParts } }
  | { ok: false; code: string; message: string }

type NumberParseResult =
  { ok: true; value: number } | { ok: false; code: string; message: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBlankValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  )
}

function padTwoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

function displayValue(value: unknown): string {
  if (typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (value === undefined) {
    return 'undefined'
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return String(value)
    }
  }
  return String(value)
}

function isValidCalendarTime(parts: TimeParts): boolean {
  const { year, month, day, hour, minute, second } = parts
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    !Number.isInteger(second)
  ) {
    return false
  }
  if (month < 1 || month > 12 || hour < 0 || hour > 23) {
    return false
  }
  if (minute < 0 || minute > 59 || second < 0 || second > 59) {
    return false
  }
  const daysInMonth = new Date(year, month, 0).getDate()
  return day >= 1 && day <= daysInMonth
}

function formatCanonicalTime(parts: TimeParts): string {
  return [
    `${parts.year}-${padTwoDigits(parts.month)}-${padTwoDigits(parts.day)}`,
    `${padTwoDigits(parts.hour)}:${padTwoDigits(parts.minute)}:${padTwoDigits(parts.second)}`,
  ].join(' ')
}

function parseZoneOffsetMinutes(zone: string): number {
  if (zone === 'Z') {
    return 0
  }
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(zone)
  if (!match) {
    return 0
  }
  const offset = Number(match[2]) * 60 + Number(match[3])
  return match[1] === '+' ? offset : -offset
}

export function parseActivityTime(raw: unknown): TimeParseResult {
  const label = ACTIVITY_FIELD_LABELS.startTime
  const example = '2026-12-12 08:30'

  if (isBlankValue(raw)) {
    return {
      ok: false,
      code: 'required',
      message: `${label}不能为空，请填写带日期和时分的时间，例如 ${example}。`,
    }
  }

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      return {
        ok: false,
        code: 'invalid_time_value',
        message: `${label}是无效的时间对象：${displayValue(raw)}，请改成 ${example} 这样的有效时间。`,
      }
    }
    const parts: TimeParts = {
      year: raw.getFullYear(),
      month: raw.getMonth() + 1,
      day: raw.getDate(),
      hour: raw.getHours(),
      minute: raw.getMinutes(),
      second: raw.getSeconds(),
    }
    return {
      ok: true,
      value: {
        canonical: formatCanonicalTime(parts),
        epoch: raw.getTime(),
        parts,
      },
    }
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return {
        ok: false,
        code: 'invalid_time_value',
        message: `${label}必须是有效时间，但收到非有限数字 ${String(raw)}。`,
      }
    }
    const date = new Date(raw)
    if (Number.isNaN(date.getTime())) {
      return {
        ok: false,
        code: 'invalid_time_value',
        message: `${label}的时间戳无法解析：${String(raw)}。`,
      }
    }
    return parseActivityTime(date) as TimeParseResult
  }

  if (typeof raw !== 'string') {
    return {
      ok: false,
      code: 'invalid_time_format',
      message: `${label}必须是时间字符串或有效 Date 对象，但收到 ${displayValue(raw)}。`,
    }
  }

  const text = raw.trim()
  const dateTimeMatch =
    /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(
      text
    )

  if (dateTimeMatch) {
    const parts: TimeParts = {
      year: Number(dateTimeMatch[1]),
      month: Number(dateTimeMatch[2]),
      day: Number(dateTimeMatch[3]),
      hour: Number(dateTimeMatch[4]),
      minute: Number(dateTimeMatch[5]),
      second: dateTimeMatch[6] ? Number(dateTimeMatch[6]) : 0,
    }

    if (!isValidCalendarTime(parts)) {
      return {
        ok: false,
        code: 'invalid_time_value',
        message: `${label}不是有效日期时间：${displayValue(raw)} 中的月份、日期、小时、分钟或秒越界。`,
      }
    }

    const zone = dateTimeMatch[7]
    const epoch = zone
      ? Date.UTC(
          parts.year,
          parts.month - 1,
          parts.day,
          parts.hour,
          parts.minute,
          parts.second
        ) -
        parseZoneOffsetMinutes(zone) * 60_000
      : new Date(
          parts.year,
          parts.month - 1,
          parts.day,
          parts.hour,
          parts.minute,
          parts.second
        ).getTime()

    return {
      ok: true,
      value: { canonical: formatCanonicalTime(parts), epoch, parts },
    }
  }

  const dateOnlyMatch =
    /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/.exec(text)
  if (dateOnlyMatch) {
    const parts: TimeParts = {
      year: Number(dateOnlyMatch[1]),
      month: Number(dateOnlyMatch[2]),
      day: Number(dateOnlyMatch[3]),
      hour: 0,
      minute: 0,
      second: 0,
    }
    if (!isValidCalendarTime(parts)) {
      return {
        ok: false,
        code: 'invalid_time_value',
        message: `${label}不是有效日期：${displayValue(raw)} 中的月份或日期越界。`,
      }
    }
    return {
      ok: true,
      value: {
        canonical: formatCanonicalTime(parts),
        epoch: new Date(parts.year, parts.month - 1, parts.day).getTime(),
        parts,
      },
    }
  }

  return {
    ok: false,
    code: 'invalid_time_format',
    message: `${label}格式无法识别：${displayValue(raw)}。请填写完整日期和时分，例如 ${example}，也支持 2026/12/12 08:30、2026-12-12T08:30 和 Date 对象。`,
  }
}

export function parseActivityStrength(raw: unknown): NumberParseResult {
  const label = ACTIVITY_FIELD_LABELS.strength

  if (isBlankValue(raw)) {
    return {
      ok: false,
      code: 'required',
      message: `${label}不能为空，请填写数字，例如 1200 或带千分位的 1,200。`,
    }
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return {
        ok: false,
        code: 'invalid_number_value',
        message: `${label}必须是有限数字，但收到 ${String(raw)}。`,
      }
    }
    return { ok: true, value: raw }
  }

  if (typeof raw === 'boolean' || typeof raw === 'object') {
    return {
      ok: false,
      code: 'invalid_number_format',
      message: `${label}必须是数字或数字字符串，但收到 ${displayValue(raw)}。`,
    }
  }

  if (typeof raw !== 'string') {
    return {
      ok: false,
      code: 'invalid_number_format',
      message: `${label}必须是数字或数字字符串，但收到 ${displayValue(raw)}。`,
    }
  }

  const normalized = raw.trim().replace(/，/g, ',')
  if (normalized.includes(',')) {
    const groupedPattern = /^[+-]?(?:\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/
    if (!groupedPattern.test(normalized)) {
      return {
        ok: false,
        code: 'invalid_number_format',
        message: `${label}的千分位写法不正确：${displayValue(raw)}。逗号必须每三位一组，例如 1,200 或 1,200.50。`,
      }
    }
  }

  const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
  const numericText = normalized.replace(/,/g, '')
  if (!numericPattern.test(numericText)) {
    return {
      ok: false,
      code: 'invalid_number_format',
      message: `${label}不是有效数字：${displayValue(raw)}。可直接填写 1200，也可填写带千分位的 1,200。`,
    }
  }

  const value = Number(numericText)
  if (!Number.isFinite(value)) {
    return {
      ok: false,
      code: 'invalid_number_value',
      message: `${label}超出可解析的数字范围：${displayValue(raw)}。`,
    }
  }

  return { ok: true, value }
}

const startTimeField = new Struct<string, null>({
  type: 'activityStartTime',
  schema: null,
  coercer: (value) => {
    const parsed = parseActivityTime(value)
    return parsed.ok
      ? parsed.value.canonical
      : typeof value === 'string'
        ? value
        : ''
  },
  validator: (value, context) => {
    const raw = context.branch[context.branch.length - 1]
    const parsed = parseActivityTime(raw)
    if (parsed.ok) {
      return true
    }
    return { type: parsed.code, message: parsed.message, value: raw }
  },
})

const strengthField = new Struct<number, null>({
  type: 'activityStrength',
  schema: null,
  coercer: (value) => {
    const parsed = parseActivityStrength(value)
    return parsed.ok ? parsed.value : Number.NaN
  },
  validator: (_value, context) => {
    const raw = context.branch[context.branch.length - 1]
    const parsed = parseActivityStrength(raw)
    if (parsed.ok) {
      return true
    }
    return { type: parsed.code, message: parsed.message, value: raw }
  },
})

export const activityConfigSchema = type({
  startTime: startTimeField,
  strength: strengthField,
})

function toActivityIssue(
  failure: Failure,
  sourceFields: ActivitySourceFields = {}
): ActivityFieldIssue {
  const field = failure.key === undefined ? 'root' : String(failure.key)
  return {
    field,
    sourceField:
      field === 'startTime' || field === 'strength'
        ? (sourceFields[field] ?? field)
        : undefined,
    label: ACTIVITY_FIELD_LABELS[field] ?? field,
    code: failure.type,
    message: failure.message,
    path: failure.path,
    value: failure.value,
  }
}

export function validateActivityConfig(
  input: unknown
): ActivityValidationResult {
  const resolvedInput = resolveActivityInput(input)
  const [error, output] = activityConfigSchema.validate(resolvedInput.input, {
    coerce: true,
  })

  if (error) {
    return {
      ok: false,
      issues: error
        .failures()
        .map((failure) => toActivityIssue(failure, resolvedInput.sourceFields)),
      value: undefined,
    }
  }

  const record = isRecord(resolvedInput.input) ? resolvedInput.input : {}
  const time = parseActivityTime(record.startTime)
  const strength = parseActivityStrength(record.strength)

  if (!time.ok || !strength.ok) {
    const issues: ActivityFieldIssue[] = []
    if (!time.ok) {
      issues.push({
        field: 'startTime',
        sourceField: resolvedInput.sourceFields.startTime ?? 'startTime',
        label: ACTIVITY_FIELD_LABELS.startTime,
        code: time.code,
        message: time.message,
        path: ['startTime'],
        value: record.startTime,
      })
    }
    if (!strength.ok) {
      issues.push({
        field: 'strength',
        sourceField: resolvedInput.sourceFields.strength ?? 'strength',
        label: ACTIVITY_FIELD_LABELS.strength,
        code: strength.code,
        message: strength.message,
        path: ['strength'],
        value: record.strength,
      })
    }
    return { ok: false, issues, value: undefined }
  }

  const value: NormalizedActivityConfig = {
    ...(output as Record<string, unknown>),
    startTime: time.value.canonical,
    startAt: time.value.epoch,
    strength: strength.value,
  }

  return { ok: true, issues: [], value }
}

export class ActivityConfigError extends Error {
  readonly issues: ActivityFieldIssue[]

  constructor(issues: ActivityFieldIssue[]) {
    super(formatActivityIssues(issues))
    this.name = 'ActivityConfigError'
    this.issues = issues
  }
}

export function formatActivityIssues(
  issues: readonly ActivityFieldIssue[]
): string {
  return issues
    .map((issue, index) => `${index + 1}. ${issue.message}`)
    .join('\n')
}

export function assertActivityConfig(input: unknown): NormalizedActivityConfig {
  const result = validateActivityConfig(input)
  if (!result.ok || !result.value) {
    throw new ActivityConfigError(result.issues)
  }
  return result.value
}

function runRoute(
  route: ActivityRouteName,
  input: unknown
): ActivityRouteResult {
  return { route, ...validateActivityConfig(input) }
}

export function saveDraftActivity(input: unknown): ActivityRouteResult {
  return runRoute('draft', input)
}

export function publishActivity(input: unknown): ActivityRouteResult {
  return runRoute('publish', input)
}

export function pushScheduledActivity(input: unknown): ActivityRouteResult {
  return runRoute('scheduled', input)
}

export const activityRouteValidators = {
  draft: saveDraftActivity,
  publish: publishActivity,
  scheduled: pushScheduledActivity,
} as const

export interface ActivityDraftStore {
  save(input: unknown): ActivityRouteResult & { draftId?: string }
  get(draftId: string): NormalizedActivityConfig | undefined
  push(draftId: string): ActivityRouteResult
  size(): number
}

export function createActivityDraftStore(): ActivityDraftStore {
  const drafts = new Map<string, NormalizedActivityConfig>()

  return {
    save(input) {
      const result = saveDraftActivity(input)
      if (!result.ok || !result.value) {
        return result
      }
      const record = isRecord(input) ? input : {}
      const draftId = String(
        record.id ?? record.activityId ?? `draft-${drafts.size + 1}`
      )
      drafts.set(draftId, result.value)
      return { ...result, draftId }
    },
    get(draftId) {
      return drafts.get(draftId)
    },
    push(draftId) {
      const draft = drafts.get(draftId)
      if (!draft) {
        return {
          route: 'scheduled',
          ok: false,
          issues: [
            {
              field: 'root',
              label: ACTIVITY_FIELD_LABELS.root,
              code: 'draft_not_found',
              message: `定时发布找不到草稿：${draftId}。`,
              path: [],
              value: draftId,
            },
          ],
          value: undefined,
        }
      }
      return pushScheduledActivity(draft)
    },
    size() {
      return drafts.size
    },
  }
}

export interface ActivityVerdict {
  route: ActivityRouteName
  index: number
  id: string | null
  ok: boolean
  issues: ActivityFieldIssue[]
  canonical: NormalizedActivityConfig | null
  conclusionKey: string
}

export interface ActivityRouteBatchReport {
  route: ActivityRouteName
  total: number
  acceptedCount: number
  rejectedCount: number
  elapsedMs: number
  verdicts: ActivityVerdict[]
}

export interface ActivityParityMismatch {
  index: number
  id: string | null
  reason: string
  draft: string
  publish: string
  scheduled: string
}

export interface ActivityExpectationMismatch {
  index: number
  id: string | null
  expectedOk: boolean
  actualOk: boolean
}

export interface ActivityParityReport {
  version: string
  total: number
  thresholdMs: number
  consistent: boolean
  budgetPassed: boolean
  maxRouteElapsedMs: number
  routeElapsedMs: Record<ActivityRouteName, number>
  mismatches: ActivityParityMismatch[]
  expectationMismatches: ActivityExpectationMismatch[]
  routes: Record<ActivityRouteName, ActivityRouteBatchReport>
  conclusionDigest: string
}

interface ParsedBatchItem {
  id: string | null
  input: unknown
  expectedOk?: boolean
}

function currentTimeMilliseconds(): number {
  const performanceApi = globalThis as { performance?: { now?: () => number } }
  return typeof performanceApi.performance?.now === 'function'
    ? performanceApi.performance.now()
    : Date.now()
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(',')}]`
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`
}

function fnv1aHex(value: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function parseBatchItem(item: unknown): ParsedBatchItem {
  if (
    isRecord(item) &&
    isRecord(item.payload) &&
    typeof item.id === 'string' &&
    'expectedOk' in item
  ) {
    return {
      id: item.id,
      input: item.payload,
      expectedOk:
        typeof item.expectedOk === 'boolean' ? item.expectedOk : undefined,
    }
  }
  if (isRecord(item)) {
    const rawId = item.id ?? item.activityId ?? item.orderId
    return {
      id: rawId === undefined || rawId === null ? null : String(rawId),
      input: item,
    }
  }
  return { id: null, input: item }
}

function verdictConclusionKey(result: ActivityRouteResult): string {
  if (!result.ok || !result.value) {
    return stableJson({
      ok: false,
      issues: result.issues.map((issue) => [
        issue.field,
        issue.code,
        issue.message,
        issue.path,
      ]),
    })
  }
  return stableJson({ ok: true, value: result.value })
}

function runRouteBatch(
  route: ActivityRouteName,
  items: readonly ParsedBatchItem[]
): ActivityRouteBatchReport {
  const startedAt = currentTimeMilliseconds()
  const verdicts: ActivityVerdict[] = items.map((item, index) => {
    const result = activityRouteValidators[route](item.input)
    return {
      route,
      index,
      id: item.id,
      ok: result.ok,
      issues: result.issues,
      canonical: result.value ?? null,
      conclusionKey: verdictConclusionKey(result),
    }
  })
  const elapsedMs = Number((currentTimeMilliseconds() - startedAt).toFixed(3))
  const acceptedCount = verdicts.filter((verdict) => verdict.ok).length

  return {
    route,
    total: items.length,
    acceptedCount,
    rejectedCount: items.length - acceptedCount,
    elapsedMs,
    verdicts,
  }
}

export function runActivityParity(
  records: readonly unknown[],
  options: { budgetMs?: number } = {}
): ActivityParityReport {
  const budgetMs = options.budgetMs ?? ACTIVITY_PERFORMANCE_BUDGET_MS
  const items = records.map(parseBatchItem)
  const routes = {
    draft: runRouteBatch('draft', items),
    publish: runRouteBatch('publish', items),
    scheduled: runRouteBatch('scheduled', items),
  } as Record<ActivityRouteName, ActivityRouteBatchReport>

  const mismatches: ActivityParityMismatch[] = []
  const expectationMismatches: ActivityExpectationMismatch[] = []

  items.forEach((item, index) => {
    const draft = routes.draft.verdicts[index]
    const publish = routes.publish.verdicts[index]
    const scheduled = routes.scheduled.verdicts[index]

    if (item.expectedOk !== undefined && draft) {
      if (draft.ok !== item.expectedOk) {
        expectationMismatches.push({
          index,
          id: item.id,
          expectedOk: item.expectedOk,
          actualOk: draft.ok,
        })
      }
    }

    if (!draft || !publish || !scheduled) {
      mismatches.push({
        index,
        id: item.id,
        reason: 'missing route verdict',
        draft: draft?.conclusionKey ?? 'missing',
        publish: publish?.conclusionKey ?? 'missing',
        scheduled: scheduled?.conclusionKey ?? 'missing',
      })
      return
    }

    if (
      draft.conclusionKey !== publish.conclusionKey ||
      draft.conclusionKey !== scheduled.conclusionKey
    ) {
      const reason =
        draft.ok !== publish.ok || draft.ok !== scheduled.ok
          ? 'accept/reject conclusion differs'
          : 'normalized value or field error differs'
      mismatches.push({
        index,
        id: item.id,
        reason,
        draft: draft.conclusionKey,
        publish: publish.conclusionKey,
        scheduled: scheduled.conclusionKey,
      })
    }
  })

  const routeElapsedMs = {
    draft: routes.draft.elapsedMs,
    publish: routes.publish.elapsedMs,
    scheduled: routes.scheduled.elapsedMs,
  }
  const maxRouteElapsedMs = Math.max(
    ...ACTIVITY_ROUTE_NAMES.map((route) => routeElapsedMs[route])
  )
  const digestInput = ACTIVITY_ROUTE_NAMES.map((route) => ({
    route,
    verdicts: routes[route].verdicts.map((verdict) => ({
      index: verdict.index,
      id: verdict.id,
      ok: verdict.ok,
      conclusionKey: verdict.conclusionKey,
    })),
  }))

  return {
    version: ACTIVITY_CONFIG_VERSION,
    total: items.length,
    thresholdMs: budgetMs,
    consistent: mismatches.length === 0,
    budgetPassed: maxRouteElapsedMs <= budgetMs,
    maxRouteElapsedMs,
    routeElapsedMs,
    mismatches,
    expectationMismatches,
    routes,
    conclusionDigest: fnv1aHex(stableJson(digestInput)),
  }
}
