/**
 * Personal Workbench domain layer (PERRY-19 local build).
 * Pure functions only: no DOM, no network, no storage. All state derives
 * from the persisted snapshot owned by storage.ts.
 *
 * Data-source integrations (微信读书 / 滴答清单 Open API) are intentionally
 * represented as source descriptors with a connection status; the sync layer
 * is a later phase and this layer stays offline-first.
 */

export type GoalMetric =
  | 'booksFinished'    // 本年读完的书（微信读书）
  | 'readingMinutes'   // 本年阅读时长（微信读书）
  | 'runKm'            // 本年跑步里程（健身记录）
  | 'workoutMinutes'   // 本年运动总时长（健身记录）
  | 'notesWritten'     // 本年新建笔记（笔记模块）
  | 'habitCheckins'    // 习惯打卡总次数（滴答清单/本地）

export interface Goal {
  id: string
  year: number
  title: string
  metric: GoalMetric
  target: number
}

export type FitnessKind = '跑步' | '力量' | '骑行' | '其他'

export interface FitnessLog {
  id: string
  date: string      // YYYY-MM-DD
  kind: FitnessKind
  minutes: number
  km?: number | undefined // present for 跑步/骑行
  note?: string
}

export interface Habit {
  id: string
  title: string
  checkedDates: string[] // YYYY-MM-DD, sorted ascending, unique
}

export interface NoteMeta {
  id: string
  title: string
  updatedAt: string
  words: number
  origin: 'manual' | 'weread-highlight' | 'ticktick-task'
}

export type SourceId = 'weread' | 'ticktick' | 'fitness' | 'notes'

export interface SourceStatus {
  id: SourceId
  label: string
  connected: boolean
  lastSyncedAt: string | null
  detail: string
}

export interface WorkbenchSnapshot {
  version: 1
  goals: Goal[]
  fitnessLogs: FitnessLog[]
  habits: Habit[]
  notes: NoteMeta[]
  sources: SourceStatus[]
}

export interface WorkbenchStats {
  booksFinished: number
  readingMinutes: number
  runKm: number
  workoutMinutes: number
  notesWritten: number
  habitCheckins: number
}

export type GoalHealth = 'onTrack' | 'behind' | 'atRisk' | 'done'

export interface GoalProgress {
  goal: Goal
  current: number
  ratio: number        // 0..1, capped
  expectedRatio: number // linear pace for the year at `asOf`
  health: GoalHealth
}

export interface AchievementRule {
  id: string
  title: string
  description: string
  test: (s: WorkbenchStats, snap: WorkbenchSnapshot, today: string) => boolean
}

const MS_PER_DAY = 86_400_000
const DAYS_PER_YEAR = 365

export function isoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function daysBetween(a: string, b: string): number {
  const from = Date.parse(`${a}T00:00:00Z`)
  const to = Date.parse(`${b}T00:00:00Z`)
  if (Number.isNaN(from) || Number.isNaN(to)) return 0
  return Math.round((to - from) / MS_PER_DAY)
}

/** Longest backwards consecutive-day streak ending on/before `today` (or `today`-1 tolerance). */
export function habitStreak(checkedDates: readonly string[], today: string): number {
  const sorted = [...new Set(checkedDates)].sort()
  if (sorted.length === 0) return 0
  let streak = 0
  let cursor = today
  const gapToLast = daysBetween(sorted[sorted.length - 1]!, cursor)
  if (gapToLast > 1) return 0
  if (gapToLast === 1) cursor = sorted[sorted.length - 1]! // streak can survive until yesterday
  for (let i = sorted.length - 1; i >= 0; i--) {
    const date = sorted[i]!
    const diff = daysBetween(date, cursor)
    if (diff === 0) { streak++; continue }
    if (diff === 1) { streak++; cursor = date; continue }
    break
  }
  return streak
}

export function deriveStats(snap: WorkbenchSnapshot): WorkbenchStats {
  const runKm = snap.fitnessLogs.reduce((sum, log) => sum + (log.km ?? 0), 0)
  const workoutMinutes = snap.fitnessLogs.reduce((sum, log) => sum + log.minutes, 0)
  const habitCheckins = snap.habits.reduce((sum, h) => sum + h.checkedDates.length, 0)
  // Books/reading minutes come from the weread source; until the sync phase
  // ships they are surfaced from notes annotated as book-finish records.
  // Phase-1 proxy: notes of origin 'weread-highlight' carry no counts, so
  // books finished is tracked via habit titled "读完一本书" style logs later.
  const readingMinutes = 0
  const booksFinished = 0
  const notesWritten = snap.notes.length
  return { booksFinished, readingMinutes, runKm, workoutMinutes, notesWritten, habitCheckins }
}

export function goalProgress(goal: Goal, stats: WorkbenchStats, asOf: string): GoalProgress {
  const current = stats[goal.metric]
  const ratio = goal.target <= 0 ? 0 : Math.min(1, current / goal.target)
  const dayOfYear = daysBetween(`${goal.year}-01-01`, asOf) + 1
  const expectedRatio = Math.min(1, Math.max(dayOfYear, 0) / DAYS_PER_YEAR)
  let health: GoalHealth
  if (ratio >= 1) health = 'done'
  else if (expectedRatio <= 0.05) health = 'onTrack' // year just started
  else if (ratio >= expectedRatio * 0.9) health = 'onTrack'
  else if (ratio >= expectedRatio * 0.6) health = 'behind'
  else health = 'atRisk'
  return { goal, current, ratio, expectedRatio, health }
}

export const ACHIEVEMENT_RULES: readonly AchievementRule[] = [
  {
    id: 'first-workout',
    title: '迈出第一步',
    description: '记录第一次运动',
    test: (s) => s.workoutMinutes > 0,
  },
  {
    id: 'run-50km',
    title: '半马在望',
    description: '累计跑步 50 公里',
    test: (s) => s.runKm >= 50,
  },
  {
    id: 'run-100km',
    title: '百公里俱乐部',
    description: '累计跑步 100 公里',
    test: (s) => s.runKm >= 100,
  },
  {
    id: 'habit-7',
    title: '一周不辍',
    description: '任一习惯连续打卡 7 天',
    test: (_s, snap, today) =>
      snap.habits.some((h) => habitStreak(h.checkedDates, today) >= 7),
  },
  {
    id: 'habit-30',
    title: '三十而立',
    description: '任一习惯连续打卡 30 天',
    test: (_s, snap, today) =>
      snap.habits.some((h) => habitStreak(h.checkedDates, today) >= 30),
  },
  {
    id: 'notes-10',
    title: '笔耕不辍',
    description: '累计 10 篇笔记',
    test: (s) => s.notesWritten >= 10,
  },
  {
    id: 'workout-600min',
    title: '十小时汗水',
    description: '累计运动 600 分钟',
    test: (s) => s.workoutMinutes >= 600,
  },
]

export function evaluateAchievements(
  snap: WorkbenchSnapshot,
  today: string,
): { unlocked: AchievementRule[]; locked: AchievementRule[] } {
  const stats = deriveStats(snap)
  const unlocked: AchievementRule[] = []
  const locked: AchievementRule[] = []
  for (const rule of ACHIEVEMENT_RULES) {
    const passed = rule.test(stats, snap, today)
    ;(passed ? unlocked : locked).push(rule)
  }
  return { unlocked, locked }
}

export function summarizeFitness(logs: readonly FitnessLog[], today: string) {
  const totalMinutes = logs.reduce((sum, l) => sum + l.minutes, 0)
  const totalKm = logs.reduce((sum, l) => sum + (l.km ?? 0), 0)
  const weekLogs = logs.filter((l) => {
    const diff = daysBetween(l.date, today)
    return diff >= 0 && diff < 7
  })
  const weekMinutes = weekLogs.reduce((sum, l) => sum + l.minutes, 0)
  return { totalMinutes, totalKm, weekMinutes, count: logs.length, weekCount: weekLogs.length }
}

export function healthLabel(health: GoalHealth): string {
  switch (health) {
    case 'done': return '已达成'
    case 'onTrack': return '按计划'
    case 'behind': return '略落后'
    case 'atRisk': return '需追赶'
  }
}

/* ---------- Backup: snapshot serialization / validation ---------- */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const GOAL_METRICS: readonly GoalMetric[] = ['booksFinished', 'readingMinutes', 'runKm', 'workoutMinutes', 'notesWritten', 'habitCheckins']
const FITNESS_KINDS: readonly FitnessKind[] = ['跑步', '力量', '骑行', '其他']
const NOTE_ORIGINS = ['manual', 'weread-highlight', 'ticktick-task'] as const

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isIsoDate(v: unknown): v is string {
  return typeof v === 'string' && ISO_DATE_RE.test(v)
}

/** Validate an unknown parsed JSON value as a WorkbenchSnapshot; reject anything malformed. */
export function parseSnapshot(input: unknown): WorkbenchSnapshot | null {
  if (!isObject(input) || input.version !== 1) return null
  const snap: WorkbenchSnapshot = {
    version: 1,
    goals: [],
    fitnessLogs: [],
    habits: [],
    notes: [],
    sources: [],
  }
  if (!Array.isArray(input.goals) || !Array.isArray(input.fitnessLogs)
    || !Array.isArray(input.habits) || !Array.isArray(input.notes)
    || !Array.isArray(input.sources)) return null

  for (const g of input.goals) {
    if (!isObject(g) || typeof g.id !== 'string' || typeof g.year !== 'number'
      || typeof g.title !== 'string' || !GOAL_METRICS.includes(g.metric as GoalMetric)
      || typeof g.target !== 'number') return null
    snap.goals.push({ id: g.id, year: g.year, title: g.title, metric: g.metric as GoalMetric, target: g.target })
  }
  for (const f of input.fitnessLogs) {
    if (!isObject(f) || typeof f.id !== 'string' || !isIsoDate(f.date)
      || !FITNESS_KINDS.includes(f.kind as FitnessKind) || typeof f.minutes !== 'number'
      || (f.km !== undefined && typeof f.km !== 'number')) return null
    snap.fitnessLogs.push({
      id: f.id, date: f.date, kind: f.kind as FitnessKind, minutes: f.minutes,
      km: f.km as number | undefined,
      ...(typeof f.note === 'string' ? { note: f.note } : {}),
    })
  }
  for (const h of input.habits) {
    if (!isObject(h) || typeof h.id !== 'string' || typeof h.title !== 'string'
      || !Array.isArray(h.checkedDates) || !h.checkedDates.every(isIsoDate)) return null
    snap.habits.push({ id: h.id, title: h.title, checkedDates: [...new Set(h.checkedDates)].sort() })
  }
  for (const n of input.notes) {
    if (!isObject(n) || typeof n.id !== 'string' || typeof n.title !== 'string'
      || !isIsoDate(n.updatedAt) || typeof n.words !== 'number'
      || !NOTE_ORIGINS.includes(n.origin as (typeof NOTE_ORIGINS)[number])) return null
    snap.notes.push({ id: n.id, title: n.title, updatedAt: n.updatedAt, words: n.words, origin: n.origin as NoteMeta['origin'] })
  }
  for (const s of input.sources) {
    if (!isObject(s) || typeof s.id !== 'string' || typeof s.label !== 'string'
      || typeof s.connected !== 'boolean' || typeof s.detail !== 'string'
      || (s.lastSyncedAt !== null && typeof s.lastSyncedAt !== 'string')) return null
    snap.sources.push({
      id: s.id as SourceId, label: s.label, connected: s.connected,
      lastSyncedAt: s.lastSyncedAt as string | null, detail: s.detail,
    })
  }
  return snap
}

export interface BackupFile {
  format: 'perry-workbench-backup'
  exportedAt: string
  snapshot: WorkbenchSnapshot
}

export function createBackup(snap: WorkbenchSnapshot, now = new Date()): string {
  const backup: BackupFile = {
    format: 'perry-workbench-backup',
    exportedAt: now.toISOString(),
    snapshot: snap,
  }
  return JSON.stringify(backup, null, 2)
}

export function parseBackup(json: string): WorkbenchSnapshot | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return null
  }
  if (!isObject(parsed) || parsed.format !== 'perry-workbench-backup' || !isObject(parsed.snapshot)) return null
  return parseSnapshot(parsed.snapshot)
}
