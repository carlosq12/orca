/**
 * Plane allows 60 requests per minute per API key and advertises
 * `X-RateLimit-Remaining` / `X-RateLimit-Reset`. Spending the last request
 * before the window resets earns a 429 for every caller, so the budget is
 * tracked per workspace and the next request waits instead.
 */

const WINDOW_MS = 60_000
const MAX_WAIT_MS = 60_000

const throttledUntilByWorkspace = new Map<string, number>()

export function getThrottleWaitMs(workspaceId: string, now = Date.now()): number {
  const until = throttledUntilByWorkspace.get(workspaceId)
  if (until === undefined) {
    return 0
  }
  if (until <= now) {
    throttledUntilByWorkspace.delete(workspaceId)
    return 0
  }
  return Math.min(until - now, MAX_WAIT_MS)
}

/** Records the advertised budget. Only an exhausted budget parks the workspace. */
export function noteRateLimitHeaders(
  workspaceId: string,
  headers: { get(name: string): string | null },
  now = Date.now()
): void {
  // Absent headers mean the deployment does not advertise a budget -- not that
  // the budget is zero. Number(null) is 0, so the null check must come first.
  const remaining = readNumericHeader(headers, 'x-ratelimit-remaining')
  if (remaining === null || remaining > 0) {
    return
  }
  parkWorkspace(workspaceId, resetAt(headers.get('x-ratelimit-reset'), now))
}

/** A 429 is authoritative even when the budget headers are absent. */
export function noteRateLimited(
  workspaceId: string,
  headers: { get(name: string): string | null },
  now = Date.now()
): number {
  const retryAfter = readNumericHeader(headers, 'retry-after')
  const until =
    retryAfter === null
      ? resetAt(headers.get('x-ratelimit-reset'), now)
      : now + Math.max(0, retryAfter) * 1000
  parkWorkspace(workspaceId, until)
  return getThrottleWaitMs(workspaceId, now)
}

export function clearRateLimit(workspaceId: string): void {
  throttledUntilByWorkspace.delete(workspaceId)
}

export function resetRateLimitState(): void {
  throttledUntilByWorkspace.clear()
}

function readNumericHeader(
  headers: { get(name: string): string | null },
  name: string
): number | null {
  const raw = headers.get(name)
  if (raw === null || raw.trim() === '') {
    return null
  }
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function parkWorkspace(workspaceId: string, until: number): void {
  const current = throttledUntilByWorkspace.get(workspaceId) ?? 0
  throttledUntilByWorkspace.set(workspaceId, Math.max(current, until))
}

// Plane sends a unix timestamp in seconds; tolerate instances that report a
// relative number of seconds instead, and fall back to a full window.
function resetAt(headerValue: string | null, now: number): number {
  const reset = Number(headerValue)
  if (!Number.isFinite(reset) || reset <= 0) {
    return now + WINDOW_MS
  }
  return reset > 1e9 ? reset * 1000 : now + reset * 1000
}
