/**
 * Server sync client (phase 2 backend).
 * The backend (server/server.mjs) exposes /api/health + /api/snapshot.
 * When reachable, the workbench keeps SQLite as the source of truth and
 * localStorage as an offline cache; otherwise it falls back to pure-local mode.
 */
import { parseSnapshot, type WorkbenchSnapshot } from './domain'

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

function apiToken(): string | null {
  try {
    return globalThis.localStorage?.getItem('workbench-api-token')
      ?? (import.meta.env.VITE_API_TOKEN as string | undefined)
      ?? null
  } catch {
    return null
  }
}

async function apiFetch(path: string, init?: RequestInit): Promise<Response | null> {
  const token = apiToken()
  try {
    return await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    })
  } catch {
    return null // network error / server not running
  }
}

/** Is the backend reachable (and authorized)? */
export async function checkServer(): Promise<boolean> {
  const res = await apiFetch('/api/health')
  return res !== null && res.ok
}

/** Load the server snapshot; null when unreachable, 404 (nothing stored yet) or invalid. */
export async function loadServerSnapshot(): Promise<WorkbenchSnapshot | null> {
  const res = await apiFetch('/api/snapshot')
  if (res === null || !res.ok) return null
  try {
    return parseSnapshot(await res.json())
  } catch {
    return null
  }
}

/** Push a snapshot; resolves false when the write failed. */
export async function saveServerSnapshot(snap: WorkbenchSnapshot): Promise<boolean> {
  const res = await apiFetch('/api/snapshot', { method: 'PUT', body: JSON.stringify(snap) })
  return res !== null && res.ok
}
