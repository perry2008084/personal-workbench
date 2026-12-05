import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { checkServer, loadServerSnapshot, saveServerSnapshot } from './api'
import {
  createBackup,
  deriveStats,
  evaluateAchievements,
  goalProgress,
  habitStreak,
  healthLabel,
  isoDate,
  parseBackup,
  summarizeFitness,
  type FitnessKind,
  type FitnessLog,
  type WorkbenchSnapshot,
} from './domain'
import { loadSnapshot, resetSnapshot, saveSnapshot } from './storage'
import '../styles/workbench.css'

const FITNESS_KINDS: FitnessKind[] = ['跑步', '力量', '骑行', '其他']

type Action =
  | { type: 'toggle-habit'; habitId: string; date: string }
  | { type: 'add-fitness'; log: FitnessLog }
  | { type: 'add-note'; title: string; words: number }
  | { type: 'replace'; snapshot: WorkbenchSnapshot }
  | { type: 'reset' }

function reducer(snap: WorkbenchSnapshot, action: Action): WorkbenchSnapshot {
  switch (action.type) {
    case 'toggle-habit': {
      const habits = snap.habits.map((h) => {
        if (h.id !== action.habitId) return h
        const has = h.checkedDates.includes(action.date)
        const checkedDates = has
          ? h.checkedDates.filter((d) => d !== action.date)
          : [...h.checkedDates, action.date].sort()
        return { ...h, checkedDates }
      })
      return { ...snap, habits }
    }
    case 'add-fitness':
      return { ...snap, fitnessLogs: [...snap.fitnessLogs, action.log] }
    case 'add-note': {
      const note = {
        id: `n-${Date.now()}`,
        title: action.title.trim() || '未命名笔记',
        updatedAt: isoDate(new Date()),
        words: action.words,
        origin: 'manual' as const,
      }
      return { ...snap, notes: [note, ...snap.notes] }
    }
    case 'replace':
      return action.snapshot
    case 'reset':
      return resetSnapshot()
  }
}

function init(): WorkbenchSnapshot {
  const snap = loadSnapshot()
  saveSnapshot(snap)
  return snap
}

export function WorkbenchView() {
  const [snap, dispatch] = useReducer(reducer, undefined, init)
  const [serverMode, setServerMode] = useState(false)
  const today = isoDate(new Date())

  // Phase 2: connect to the backend. On first contact the server snapshot
  // (if any) replaces the local cache; otherwise the local snapshot seeds it.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!(await checkServer())) return
      const serverSnap = await loadServerSnapshot()
      if (cancelled) return
      setServerMode(true)
      if (serverSnap) {
        saveSnapshot(serverSnap)
        dispatch({ type: 'replace', snapshot: serverSnap })
      } else {
        void saveServerSnapshot(loadSnapshot())
      }
    })()
    return () => { cancelled = true }
  }, [])

  const stats = useMemo(() => deriveStats(snap), [snap])
  const progresses = useMemo(
    () => snap.goals.map((g) => goalProgress(g, stats, today)),
    [snap.goals, stats, today],
  )
  const fitness = useMemo(
    () => summarizeFitness(snap.fitnessLogs, today),
    [snap.fitnessLogs, today],
  )
  const achievements = useMemo(
    () => evaluateAchievements(snap, today),
    [snap, today],
  )

  function onDispatch(action: Action) {
    const next = reducer(snap, action)
    saveSnapshot(next)
    if (serverMode) void saveServerSnapshot(next)
    dispatch(action)
  }

  function exportBackup() {
    const blob = new Blob([createBackup(snap)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `workbench-backup-${today}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const importInput = useRef<HTMLInputElement | null>(null)
  function importBackup(file: File) {
    void file.text().then((text) => {
      const restored = parseBackup(text)
      if (restored) onDispatch({ type: 'replace', snapshot: restored })
    })
  }

  function addFitness(form: FormData) {
    const kind = (String(form.get('kind') || '跑步') as FitnessKind)
    const minutes = Number(form.get('minutes') || 0)
    const kmRaw = Number(form.get('km') || 0)
    if (!Number.isFinite(minutes) || minutes <= 0) return
    onDispatch({
      type: 'add-fitness',
      log: {
        id: `f-${Date.now()}`,
        date: String(form.get('date') || today),
        kind,
        minutes,
        km: kmRaw > 0 ? kmRaw : undefined,
      },
    })
  }

  return (
    <div className="wb">
      <div className="wb-shell">
        <header className="wb-header">
          <div>
            <h1>个人工作台</h1>
            <div className="wb-sub">
              年度目标 · 读书 · 任务习惯 · 健身 · 笔记 · 成就
              <span className={`wb-sync${serverMode ? ' is-on' : ''}`}>
                {serverMode ? '☁ 已同步服务端' : '本地模式（未连接后端）'}
              </span>
            </div>
          </div>
          <nav style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <button className="wb-reset" onClick={exportBackup} type="button">
              导出备份
            </button>
            <button
              className="wb-reset"
              onClick={() => importInput.current?.click()}
              type="button"
            >
              导入备份
            </button>
            <input
              ref={importInput}
              type="file"
              aria-label="选择备份文件"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) importBackup(file)
                e.target.value = ''
              }}
            />
            <button
              className="wb-reset"
              onClick={() => onDispatch({ type: 'reset' })}
              type="button"
            >
              重置演示数据
            </button>
          </nav>
        </header>

        <section className="wb-grid">
          {progresses.map(({ goal, current, ratio, expectedRatio, health }) => (
            <div key={goal.id} className="wb-card wb-goal">
              <div className="wb-goal-top">
                <span className="wb-goal-title">{goal.title}</span>
                <span className={`wb-goal-health wb-goal-health--${health}`}>
                  {healthLabel(health)}
                </span>
              </div>
              <div className="wb-bar">
                <div className="wb-bar-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
                <div
                  className="wb-bar-mark"
                  style={{ left: `${Math.round(expectedRatio * 100)}%` }}
                  aria-label="年度进度基准"
                />
              </div>
              <div className="wb-goal-nums">
                <span>{current} / {goal.target}</span>
                <span>{Math.round(ratio * 100)}%</span>
              </div>
            </div>
          ))}
        </section>

        <section className="wb-grid">
          <div className="wb-card">
            <h2>今日习惯</h2>
            <div className="wb-habit">
              {snap.habits.map((h) => {
                const checkedToday = h.checkedDates.includes(today)
                const streak = habitStreak(h.checkedDates, today)
                return (
                  <div key={h.id} className="wb-habit-row">
                    <span>
                      <span className="wb-habit-name">{h.title}</span>
                      <span className="wb-streak">连续 {streak} 天</span>
                    </span>
                    <button
                      type="button"
                      className="wb-check"
                      aria-pressed={checkedToday}
                      onClick={() => onDispatch({ type: 'toggle-habit', habitId: h.id, date: today })}
                    >
                      {checkedToday ? '已打卡' : '打卡'}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="wb-card">
            <h2>健身记录</h2>
            <form
              className="wb-form"
              onSubmit={(e) => { e.preventDefault(); addFitness(new FormData(e.currentTarget)); e.currentTarget.reset() }}
            >
              <label className="wb-field">日期
                <input name="date" type="date" defaultValue={today} required />
              </label>
              <label className="wb-field">类型
                <select name="kind" defaultValue="跑步">
                  {FITNESS_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
              <label className="wb-field">时长(分)
                <input name="minutes" type="number" min="1" max="600" defaultValue="30" required />
              </label>
              <label className="wb-field">距离(km)
                <input name="km" type="number" min="0" step="0.1" />
              </label>
              <button className="wb-add" type="submit">添加</button>
            </form>
            <ul className="wb-fitness-list">
              {[...snap.fitnessLogs].reverse().slice(0, 6).map((l) => (
                <li key={l.id}>
                  <span>{l.date} · {l.kind}</span>
                  <span className="wb-dim">{l.minutes} 分钟{l.km ? ` · ${l.km} km` : ''}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="wb-card">
            <h2>本周概览</h2>
            <div className="wb-stats">
              <div className="wb-stat"><b>{fitness.weekMinutes}</b><span>本周运动分钟</span></div>
              <div className="wb-stat"><b>{Math.round(fitness.totalKm)}</b><span>累计公里</span></div>
              <div className="wb-stat"><b>{fitness.totalMinutes}</b><span>累计分钟</span></div>
              <div className="wb-stat"><b>{stats.habitCheckins}</b><span>习惯打卡总数</span></div>
            </div>
          </div>
        </section>

        <section className="wb-grid">
          <div className="wb-card">
            <h2>笔记</h2>
            <form
              className="wb-form"
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                const title = String(data.get('title') || '')
                const words = Number(data.get('words') || 0)
                if (title.trim()) onDispatch({ type: 'add-note', title, words })
                e.currentTarget.reset()
              }}
            >
              <label className="wb-field">标题
                <input name="title" required />
              </label>
              <label className="wb-field">字数
                <input name="words" type="number" min="0" defaultValue="200" />
              </label>
              <button className="wb-add" type="submit">记一笔</button>
            </form>
            <div className="wb-notes">
              {snap.notes.map((n) => (
                <div key={n.id} className="wb-note">
                  <span>{n.title}</span>
                  <small>
                    {n.updatedAt} · {n.words} 字
                    {n.origin !== 'manual' && <span className="wb-tag">来自{n.origin === 'weread-highlight' ? '读书划线' : '滴答任务'}</span>}
                  </small>
                </div>
              ))}
            </div>
          </div>

          <div className="wb-card">
            <h2>成就墙</h2>
            <div className="wb-ach">
              {achievements.unlocked.map((a) => (
                <div key={a.id} className="wb-ach-item is-unlocked">
                  <b>🏅 {a.title}</b><small>{a.description}</small>
                </div>
              ))}
              {achievements.locked.map((a) => (
                <div key={a.id} className="wb-ach-item is-locked">
                  <b>{a.title}</b><small>{a.description}</small>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="wb-card wb-card--wide">
          <h2>数据源状态</h2>
          <div className="wb-sources">
            {snap.sources.map((s) => (
              <div key={s.id} className="wb-source">
                <span className={`wb-dot${s.connected ? ' is-on' : ''}`} aria-label={s.connected ? '已连接' : '未连接'} />
                <span>
                  <b>{s.label}</b>
                  <small>{s.detail}</small>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
