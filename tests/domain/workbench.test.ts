import { describe, expect, it } from 'vitest'
import {
  ACHIEVEMENT_RULES,
  createBackup,
  deriveStats,
  evaluateAchievements,
  goalProgress,
  habitStreak,
  isoDate,
  parseBackup,
  summarizeFitness,
  type WorkbenchSnapshot,
} from '../../src/workbench/domain'

function snapshot(overrides: Partial<WorkbenchSnapshot> = {}): WorkbenchSnapshot {
  return {
    version: 1,
    goals: [],
    fitnessLogs: [],
    habits: [],
    notes: [],
    sources: [],
    ...overrides,
  }
}

describe('habitStreak', () => {
  it('returns 0 for an empty habit', () => {
    expect(habitStreak([], '2026-06-01')).toBe(0)
  })

  it('counts a streak ending today', () => {
    expect(habitStreak(['2026-05-30', '2026-05-31', '2026-06-01'], '2026-06-01')).toBe(3)
  })

  it('keeps a streak that ended yesterday', () => {
    expect(habitStreak(['2026-05-30', '2026-05-31'], '2026-06-01')).toBe(2)
  })

  it('breaks when the gap is two days or more', () => {
    expect(habitStreak(['2026-05-28', '2026-05-29'], '2026-06-01')).toBe(0)
  })

  it('ignores duplicates and unsorted input', () => {
    expect(habitStreak(['2026-06-01', '2026-05-31', '2026-05-31'], '2026-06-01')).toBe(2)
  })
})

describe('deriveStats', () => {
  it('aggregates fitness and habit data', () => {
    const snap = snapshot({
      fitnessLogs: [
        { id: 'a', date: '2026-06-01', kind: '跑步', minutes: 30, km: 5 },
        { id: 'b', date: '2026-06-02', kind: '力量', minutes: 45 },
      ],
      habits: [
        { id: 'h1', title: '读书', checkedDates: ['2026-06-01'] },
        { id: 'h2', title: '运动', checkedDates: ['2026-06-01', '2026-06-02'] },
      ],
      notes: [{ id: 'n1', title: 't', updatedAt: '2026-06-01', words: 10, origin: 'manual' }],
    })
    const stats = deriveStats(snap)
    expect(stats.runKm).toBe(5)
    expect(stats.workoutMinutes).toBe(75)
    expect(stats.habitCheckins).toBe(3)
    expect(stats.notesWritten).toBe(1)
  })
})

describe('goalProgress', () => {
  const goal = { id: 'g', year: 2026, title: '跑 100 km', metric: 'runKm' as const, target: 100 }

  it('marks a completed goal as done', () => {
    const p = goalProgress(goal, { booksFinished: 0, readingMinutes: 0, runKm: 120, workoutMinutes: 0, notesWritten: 0, habitCheckins: 0 }, '2026-06-01')
    expect(p.health).toBe('done')
    expect(p.ratio).toBe(1)
  })

  it('flags a badly lagging goal as atRisk', () => {
    // ~42% through the year with 10% of the target done.
    const p = goalProgress(goal, { booksFinished: 0, readingMinutes: 0, runKm: 10, workoutMinutes: 0, notesWritten: 0, habitCheckins: 0 }, '2026-06-01')
    expect(p.health).toBe('atRisk')
  })

  it('treats the start of the year as onTrack', () => {
    const p = goalProgress(goal, { booksFinished: 0, readingMinutes: 0, runKm: 0, workoutMinutes: 0, notesWritten: 0, habitCheckins: 0 }, '2026-01-02')
    expect(p.health).toBe('onTrack')
  })
})

describe('summarizeFitness', () => {
  it('separates weekly from total activity', () => {
    const today = '2026-06-08'
    const summary = summarizeFitness([
      { id: '1', date: '2026-06-08', kind: '跑步', minutes: 30, km: 5 },
      { id: '2', date: '2026-06-03', kind: '骑行', minutes: 40, km: 12 },
      { id: '3', date: '2026-05-01', kind: '力量', minutes: 50 },
    ], today)
    expect(summary.totalMinutes).toBe(120)
    expect(summary.weekMinutes).toBe(70)
    expect(summary.totalKm).toBe(17)
  })
})

describe('evaluateAchievements', () => {
  it('unlocks the first-workout achievement from a single log', () => {
    const snap = snapshot({
      fitnessLogs: [{ id: '1', date: '2026-06-01', kind: '跑步', minutes: 20, km: 3 }],
    })
    const { unlocked } = evaluateAchievements(snap, '2026-06-01')
    expect(unlocked.map((a) => a.id)).toContain('first-workout')
  })

  it('unlocks the 7-day habit streak achievement', () => {
    const snap = snapshot({
      habits: [{
        id: 'h', title: '读书',
        checkedDates: ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07'],
      }],
    })
    const { unlocked } = evaluateAchievements(snap, '2026-06-07')
    expect(unlocked.map((a) => a.id)).toContain('habit-7')
  })

  it('keeps everything locked for an empty snapshot', () => {
    const { unlocked } = evaluateAchievements(snapshot(), '2026-06-01')
    expect(unlocked).toHaveLength(0)
    expect(ACHIEVEMENT_RULES.length).toBeGreaterThan(0)
  })
})

describe('isoDate', () => {
  it('formats with zero padding', () => {
    expect(isoDate(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

describe('backup serialization', () => {
  const snap: WorkbenchSnapshot = {
    version: 1,
    goals: [{ id: 'g', year: 2026, title: '跑 100 km', metric: 'runKm', target: 100 }],
    fitnessLogs: [{ id: 'f', date: '2026-06-01', kind: '跑步', minutes: 30, km: 5 }],
    habits: [{ id: 'h', title: '读书', checkedDates: ['2026-06-01', '2026-06-02'] }],
    notes: [{ id: 'n', title: 't', updatedAt: '2026-06-01', words: 10, origin: 'manual' }],
    sources: [{ id: 'fitness', label: '健身记录', connected: true, lastSyncedAt: null, detail: 'x' }],
  }

  it('round-trips a snapshot through createBackup/parseBackup', () => {
    const restored = parseBackup(createBackup(snap))
    expect(restored).toEqual(snap)
  })

  it('rejects JSON that is not a backup file', () => {
    expect(parseBackup(JSON.stringify(snap))).toBeNull()
    expect(parseBackup('not json')).toBeNull()
  })

  it('rejects a backup with a malformed snapshot', () => {
    const bad = JSON.stringify({ format: 'perry-workbench-backup', exportedAt: 'x', snapshot: { ...snap, goals: [{ id: 1 }] } })
    expect(parseBackup(bad)).toBeNull()
  })

  it('rejects invalid dates and kinds in fitness logs', () => {
    const bad = JSON.stringify({
      format: 'perry-workbench-backup',
      snapshot: { ...snap, fitnessLogs: [{ id: 'f', date: '2026/06/01', kind: '跑步', minutes: 30 }] },
    })
    expect(parseBackup(bad)).toBeNull()
  })

  it('deduplicates habit dates on import', () => {
    const dup = JSON.parse(createBackup(snap)) as { snapshot: { habits: { checkedDates: string[] }[] } }
    dup.snapshot.habits[0]!.checkedDates = ['2026-06-02', '2026-06-01', '2026-06-01']
    const restored = parseBackup(JSON.stringify(dup))
    expect(restored?.habits[0]?.checkedDates).toEqual(['2026-06-01', '2026-06-02'])
  })
})
