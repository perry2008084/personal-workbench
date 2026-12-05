/**
 * Personal Workbench backend (phase 2).
 *
 * Zero-dependency Node server:
 *  - SQLite persistence via node:sqlite (snapshot stored as validated JSON)
 *  - JSON-file backup rotation on every write (data/backups/, keep last 30)
 *  - REST: GET/PUT /api/snapshot, GET /api/health
 *  - optional bearer-token auth (WORKBENCH_TOKEN)
 *  - serves the built SPA from dist/ so one process = whole deployment
 *
 * Run: node server/server.mjs   (see README for env vars)
 */
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, existsSync, readFileSync, readdirSync, writeFileSync, unlinkSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PORT = Number(process.env.PORT || 8080)
const HOST = process.env.HOST || '0.0.0.0'
const DB_DIR = process.env.DB_DIR || join(ROOT, 'data')
const DB_PATH = process.env.DB_PATH || join(DB_DIR, 'workbench.db')
const BACKUP_DIR = join(DB_DIR, 'backups')
const DIST_DIR = process.env.DIST_DIR || join(ROOT, 'dist')
const KEEP_BACKUPS = Number(process.env.KEEP_BACKUPS || 30)

/** Read at request time so tests (and runtime config) can change it. */
function getToken() {
  return process.env.WORKBENCH_TOKEN || ''
}

mkdirSync(BACKUP_DIR, { recursive: true })

const db = new DatabaseSync(DB_PATH)
db.exec(`
  CREATE TABLE IF NOT EXISTS snapshot (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`)

/* ---------- snapshot validation (server-side mirror of domain.ts) ---------- */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const GOAL_METRICS = ['booksFinished', 'readingMinutes', 'runKm', 'workoutMinutes', 'notesWritten', 'habitCheckins']
const FITNESS_KINDS = ['跑步', '力量', '骑行', '其他']
const NOTE_ORIGINS = ['manual', 'weread-highlight', 'ticktick-task']

function isObj(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Strict validation; returns a normalized snapshot object or null. */
function validateSnapshot(input) {
  if (!isObj(input) || input.version !== 1) return null
  for (const key of ['goals', 'fitnessLogs', 'habits', 'notes', 'sources']) {
    if (!Array.isArray(input[key])) return null
  }
  for (const g of input.goals) {
    if (!isObj(g) || typeof g.id !== 'string' || typeof g.year !== 'number'
      || typeof g.title !== 'string' || !GOAL_METRICS.includes(g.metric)
      || typeof g.target !== 'number') return null
  }
  for (const f of input.fitnessLogs) {
    if (!isObj(f) || typeof f.id !== 'string' || typeof f.date !== 'string'
      || !ISO_DATE.test(f.date) || !FITNESS_KINDS.includes(f.kind)
      || typeof f.minutes !== 'number'
      || (f.km !== undefined && typeof f.km !== 'number')) return null
  }
  for (const h of input.habits) {
    if (!isObj(h) || typeof h.id !== 'string' || typeof h.title !== 'string'
      || !Array.isArray(h.checkedDates)
      || !h.checkedDates.every((d) => typeof d === 'string' && ISO_DATE.test(d))) return null
  }
  for (const n of input.notes) {
    if (!isObj(n) || typeof n.id !== 'string' || typeof n.title !== 'string'
      || typeof n.updatedAt !== 'string' || !ISO_DATE.test(n.updatedAt)
      || typeof n.words !== 'number' || !NOTE_ORIGINS.includes(n.origin)) return null
  }
  for (const s of input.sources) {
    if (!isObj(s) || typeof s.id !== 'string' || typeof s.label !== 'string'
      || typeof s.connected !== 'boolean' || typeof s.detail !== 'string'
      || !(s.lastSyncedAt === null || typeof s.lastSyncedAt === 'string')) return null
  }
  return input
}

/* ---------- persistence + backup rotation ---------- */

function readSnapshotRow() {
  return db.prepare('SELECT json, updated_at FROM snapshot WHERE id = 1').get()
}

function writeSnapshot(snap) {
  const now = new Date().toISOString()
  db.prepare('INSERT INTO snapshot (id, json, updated_at) VALUES (1, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at')
    .run(JSON.stringify(snap), now)
  writeBackup(snap, now)
  return now
}

function writeBackup(snap, now) {
  const stamp = now.replace(/[:.]/g, '-')
  const file = join(BACKUP_DIR, `snapshot-${stamp}.json`)
  try {
    writeFileSync(file, JSON.stringify(snap, null, 2))
    pruneBackups()
  } catch (err) {
    console.error('[backup] failed:', err.message)
  }
}

function pruneBackups() {
  try {
    const files = readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith('snapshot-') && f.endsWith('.json'))
      .map((f) => ({ f, mtime: statSync(join(BACKUP_DIR, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)
    for (const { f } of files.slice(KEEP_BACKUPS)) {
      unlinkSync(join(BACKUP_DIR, f))
    }
  } catch {
    // best-effort rotation
  }
}

/* ---------- HTTP plumbing ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type })
  if (Buffer.isBuffer(body) || body instanceof Uint8Array) return res.end(body)
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}

function authorized(req) {
  const token = getToken()
  if (!token) return true
  return req.headers.authorization === `Bearer ${token}`
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > 5 * 1024 * 1024) { reject(new Error('payload too large')); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function serveStatic(req, res, pathname) {
  let filePath = join(DIST_DIR, pathname === '/' ? 'index.html' : pathname)
  filePath = normalize(filePath)
  if (!filePath.startsWith(normalize(DIST_DIR))) return send(res, 403, { error: 'forbidden' })
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    // SPA fallback: unknown paths render the app
    filePath = join(DIST_DIR, 'index.html')
    if (!existsSync(filePath)) return send(res, 404, { error: 'dist/ not built; run npm run build' })
  }
  const body = readFileSync(filePath)
  send(res, 200, body, MIME[extname(filePath)] || 'application/octet-stream')
}

function createApp() {
  return createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const pathname = decodeURIComponent(url.pathname)

    if (pathname.startsWith('/api/')) {
      if (!authorized(req)) return send(res, 401, { error: 'unauthorized' })
      if (pathname === '/api/health') {
        const row = readSnapshotRow()
        return send(res, 200, { ok: true, hasSnapshot: Boolean(row), updatedAt: row?.updated_at ?? null })
      }
      if (pathname === '/api/snapshot') {
        if (req.method === 'GET') {
          const row = readSnapshotRow()
          if (!row) return send(res, 404, { error: 'no snapshot stored yet' })
          return send(res, 200, JSON.parse(row.json))
        }
        if (req.method === 'PUT') {
          Promise.resolve(readBody(req)).then((body) => {
            let parsed
            try { parsed = JSON.parse(body) } catch { return send(res, 400, { error: 'invalid JSON' }) }
            const snap = validateSnapshot(parsed)
            if (!snap) return send(res, 400, { error: 'invalid snapshot payload' })
            const updatedAt = writeSnapshot(snap)
            return send(res, 200, { ok: true, updatedAt })
          }).catch((err) => send(res, 500, { error: err.message }))
          return
        }
        return send(res, 405, { error: 'method not allowed' })
      }
      return send(res, 404, { error: 'not found' })
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, { error: 'method not allowed' })
    }
    serveStatic(req, res, pathname)
  })
}

export { createApp, validateSnapshot, writeSnapshot, readSnapshotRow, DB_DIR, BACKUP_DIR }

/* ---------- main entry (not under test) ---------- */

if (process.env.NODE_ENV !== 'test') {
  const server = createApp()
  server.listen(PORT, HOST, () => {
    console.log(`personal-workbench server listening on http://${HOST}:${PORT}`)
    if (!existsSync(DIST_DIR)) console.warn('dist/ not found — run `npm run build` to serve the UI')
    if (!getToken()) console.warn('WORKBENCH_TOKEN not set — API is open to anyone who can reach this port')
    console.log(`data dir: ${DB_DIR} (SQLite + JSON backups in ${BACKUP_DIR})`)
  })
}
