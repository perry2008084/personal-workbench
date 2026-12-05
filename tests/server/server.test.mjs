import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// Env must be set before importing the server module (it binds DB paths at import).
const tmp = mkdtempSync(join(tmpdir(), 'wb-server-'))
process.env.NODE_ENV = 'test'
process.env.DB_DIR = tmp

const { createApp, validateSnapshot, writeSnapshot, readSnapshotRow, BACKUP_DIR } = await import('../../server/server.mjs')

const validSnapshot = {
  version: 1,
  goals: [{ id: 'g1', year: 2026, title: '跑 100 km', metric: 'runKm', target: 100 }],
  fitnessLogs: [{ id: 'f1', date: '2026-06-01', kind: '跑步', minutes: 30, km: 5 }],
  habits: [{ id: 'h1', title: '读书', checkedDates: ['2026-06-01'] }],
  notes: [{ id: 'n1', title: 't', updatedAt: '2026-06-01', words: 10, origin: 'manual' }],
  sources: [{ id: 'fitness', label: '健身记录', connected: true, lastSyncedAt: null, detail: 'x' }],
}

function listen(app) {
  return new Promise((resolve) => app.listen(0, '127.0.0.1', () => resolve(app)))
}

async function req(server, method, path, body, headers = {}) {
  const { port } = server.address()
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('validateSnapshot', () => {
  it('accepts a valid snapshot', () => {
    assert.equal(validateSnapshot(validSnapshot), validSnapshot)
  })
  it('rejects non-objects and wrong versions', () => {
    assert.equal(validateSnapshot(null), null)
    assert.equal(validateSnapshot('x'), null)
    assert.equal(validateSnapshot({ ...validSnapshot, version: 2 }), null)
  })
  it('rejects malformed entries', () => {
    assert.equal(validateSnapshot({ ...validSnapshot, goals: [{ id: 1 }] }), null)
    assert.equal(validateSnapshot({ ...validSnapshot, fitnessLogs: [{ id: 'f', date: '2026/06/01', kind: '跑步', minutes: 5 }] }), null)
    assert.equal(validateSnapshot({ ...validSnapshot, notes: [{ id: 'n', title: 't', updatedAt: 'x', words: 1, origin: 'manual' }] }), null)
  })
})

describe('sqlite persistence helpers', () => {
  it('writeSnapshot then readSnapshotRow round-trips', () => {
    writeSnapshot(validSnapshot)
    const row = readSnapshotRow()
    assert.ok(row)
    assert.deepEqual(JSON.parse(row.json), validSnapshot)
    assert.ok(row.updated_at)
  })
  it('writes a rotated JSON backup file', () => {
    writeSnapshot(validSnapshot)
    const files = readdirSync(BACKUP_DIR).filter((f) => f.startsWith('snapshot-'))
    assert.ok(files.length >= 1)
    const content = JSON.parse(readFileSync(join(BACKUP_DIR, files[0]), 'utf8'))
    assert.deepEqual(content, validSnapshot)
  })
})

describe('server API', () => {
  let server
  before(async () => { server = await listen(createApp()) })
  after(() => server.close())

  it('GET /api/health reports ok with snapshot state', async () => {
    const res = await req(server, 'GET', '/api/health')
    assert.equal(res.status, 200)
    const body = JSON.parse(await res.text())
    assert.equal(body.ok, true)
    assert.equal(body.hasSnapshot, true)
  })

  it('PUT then GET round-trips the snapshot', async () => {
    const put = await req(server, 'PUT', '/api/snapshot', validSnapshot)
    assert.equal(put.status, 200)
    assert.equal(JSON.parse(await put.text()).ok, true)

    const got = await req(server, 'GET', '/api/snapshot')
    assert.equal(got.status, 200)
    assert.deepEqual(JSON.parse(await got.text()), validSnapshot)
  })

  it('rejects invalid JSON body with 400', async () => {
    const { port } = server.address()
    const res = await fetch(`http://127.0.0.1:${port}/api/snapshot`, { method: 'PUT', body: 'not json' })
    assert.equal(res.status, 400)
  })

  it('rejects an invalid snapshot with 400', async () => {
    const res = await req(server, 'PUT', '/api/snapshot', { version: 1, goals: 'nope' })
    assert.equal(res.status, 400)
  })

  it('405s unsupported methods and 404s unknown API paths', async () => {
    assert.equal((await req(server, 'DELETE', '/api/snapshot')).status, 405)
    assert.equal((await req(server, 'GET', '/api/nope')).status, 404)
  })

  it('serves the SPA fallback from dist when built', async () => {
    const res = await req(server, 'GET', '/')
    // dist/ exists in this repo after build; fallback serves index.html
    if (res.status === 200) {
      const text = await res.text()
      assert.ok(text.includes('<div id="root">') || text.includes('root'))
    } else {
      assert.equal(res.status, 404)
    }
  })
})

describe('server API auth', () => {
  it('401s wrong bearer token, accepts the right one', async () => {
    process.env.WORKBENCH_TOKEN = 'secret'
    try {
      const server = await listen(createApp())
      const denied = await req(server, 'GET', '/api/health', undefined, { authorization: 'Bearer wrong' })
      assert.equal(denied.status, 401)
      const allowed = await req(server, 'GET', '/api/health', undefined, { authorization: 'Bearer secret' })
      assert.equal(allowed.status, 200)
      server.close()
    } finally {
      delete process.env.WORKBENCH_TOKEN
    }
  })
})
