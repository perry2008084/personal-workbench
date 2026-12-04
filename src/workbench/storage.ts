/**
 * Snapshot persistence for the personal workbench.
 * Single user, single browser: localStorage keyed under WORKBENCH_KEY.
 * The sync sources (weread / ticktick) are placeholders in phase 1 and only
 * contribute a connection status until the sync workers land.
 */
import { isoDate, type WorkbenchSnapshot } from './domain'

const WORKBENCH_KEY = 'perry-workbench-snapshot-v1'

function daysAgo(n: number): string {
  return isoDate(new Date(Date.now() - n * 86_400_000))
}

export function createSeedSnapshot(): WorkbenchSnapshot {
  const currentYear = new Date().getFullYear()
  return {
    version: 1,
    goals: [
      { id: 'goal-run', year: currentYear, title: `全年跑 500 km`, metric: 'runKm', target: 500 },
      { id: 'goal-workout', year: currentYear, title: '运动 120 小时', metric: 'workoutMinutes', target: 7_200 },
      { id: 'goal-notes', year: currentYear, title: '写满 100 篇笔记', metric: 'notesWritten', target: 100 },
      { id: 'goal-habit', year: currentYear, title: '习惯打卡 300 次', metric: 'habitCheckins', target: 300 },
    ],
    fitnessLogs: [
      { id: 'f1', date: daysAgo(6), kind: '跑步', minutes: 35, km: 5.2 },
      { id: 'f2', date: daysAgo(4), kind: '力量', minutes: 45 },
      { id: 'f3', date: daysAgo(2), kind: '跑步', minutes: 42, km: 6.1 },
      { id: 'f4', date: daysAgo(0), kind: '骑行', minutes: 60, km: 18 },
    ],
    habits: [
      { id: 'h-reading', title: '读书 30 分钟', checkedDates: [daysAgo(4), daysAgo(3), daysAgo(2), daysAgo(1)] },
      { id: 'h-workout', title: '运动打卡', checkedDates: [daysAgo(2), daysAgo(1), daysAgo(0)] },
      { id: 'h-english', title: '背单词', checkedDates: [daysAgo(5)] },
    ],
    notes: [
      { id: 'n1', title: '年度目标拆解', updatedAt: daysAgo(3), words: 620, origin: 'manual' },
      { id: 'n2', title: '《纳瓦尔宝典》划线摘录', updatedAt: daysAgo(1), words: 340, origin: 'weread-highlight' },
      { id: 'n3', title: '周复盘 W14', updatedAt: daysAgo(0), words: 480, origin: 'manual' },
    ],
    sources: [
      { id: 'weread', label: '微信读书', connected: false, lastSyncedAt: null, detail: '阶段三接入：Web Cookie 同步书架/进度/划线' },
      { id: 'ticktick', label: '滴答清单', connected: false, lastSyncedAt: null, detail: '阶段二接入：官方 Open API 同步任务与习惯' },
      { id: 'fitness', label: '健身记录', connected: true, lastSyncedAt: new Date().toISOString(), detail: '本地记录，即时生效' },
      { id: 'notes', label: '笔记', connected: true, lastSyncedAt: new Date().toISOString(), detail: '本地 Markdown 索引（阶段四接入 Obsidian 目录）' },
    ],
  }
}

export function loadSnapshot(): WorkbenchSnapshot {
  try {
    const raw = globalThis.localStorage?.getItem(WORKBENCH_KEY)
    if (!raw) return createSeedSnapshot()
    const parsed = JSON.parse(raw) as WorkbenchSnapshot
    if (parsed?.version === 1 && Array.isArray(parsed.goals)) return parsed
  } catch {
    // fall through to a fresh snapshot
  }
  return createSeedSnapshot()
}

export function saveSnapshot(snap: WorkbenchSnapshot): void {
  try {
    globalThis.localStorage?.setItem(WORKBENCH_KEY, JSON.stringify(snap))
  } catch {
    // persistence is best-effort; the in-memory state still works
  }
}

export function resetSnapshot(): WorkbenchSnapshot {
  try {
    globalThis.localStorage?.removeItem(WORKBENCH_KEY)
  } catch {
    // ignore
  }
  return createSeedSnapshot()
}
