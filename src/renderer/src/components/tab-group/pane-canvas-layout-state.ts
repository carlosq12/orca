import type { TabGroupLayoutNode } from '../../../../shared/tab-types'

export type PaneCanvasBounds = {
  x: number
  y: number
  width: number
  height: number
}

export type PaneCanvasPreferences = {
  snap: boolean
  preventOverlap: boolean
}

export type PaneCanvasWorkspaceState = {
  version: 2
  mode: 'split' | 'canvas'
  boundsByTerminalTabId: Record<string, PaneCanvasBounds>
  preferences: PaneCanvasPreferences
}

export const PANE_CANVAS_GRID_SIZE = 8
export const PANE_CANVAS_GAP = 8
export const PANE_CANVAS_MIN_WIDTH = 320
export const PANE_CANVAS_MIN_HEIGHT = 220
export const PANE_CANVAS_DEFAULT_WIDTH = 560
export const PANE_CANVAS_DEFAULT_HEIGHT = 360
const PANE_CANVAS_STORAGE_PREFIX = 'orca:pane-canvas:v2:'
const LOCAL_EDGE_SNAP_THRESHOLD = 10

const DEFAULT_PREFERENCES: PaneCanvasPreferences = {
  snap: true,
  preventOverlap: true
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function normalizeBounds(value: unknown, fallback: PaneCanvasBounds): PaneCanvasBounds {
  const candidate = value && typeof value === 'object' ? (value as Partial<PaneCanvasBounds>) : {}
  return {
    x: Math.max(0, finiteNumber(candidate.x, fallback.x)),
    y: Math.max(0, finiteNumber(candidate.y, fallback.y)),
    width: Math.max(PANE_CANVAS_MIN_WIDTH, finiteNumber(candidate.width, fallback.width)),
    height: Math.max(PANE_CANVAS_MIN_HEIGHT, finiteNumber(candidate.height, fallback.height))
  }
}

export function collectPaneCanvasGroupIds(layout: TabGroupLayoutNode): string[] {
  if (layout.type === 'leaf') {
    return [layout.groupId]
  }
  return [...collectPaneCanvasGroupIds(layout.first), ...collectPaneCanvasGroupIds(layout.second)]
}

export function arrangePaneCanvasBounds(
  terminalTabIds: readonly string[],
  viewportWidth = 1280,
  currentBounds: Readonly<Record<string, PaneCanvasBounds>> = {}
): Record<string, PaneCanvasBounds> {
  const rightEdge = Math.max(PANE_CANVAS_DEFAULT_WIDTH, viewportWidth - PANE_CANVAS_GAP)
  const arranged: Record<string, PaneCanvasBounds> = {}
  let x = PANE_CANVAS_GAP
  let y = PANE_CANVAS_GAP
  let rowHeight = 0
  for (const terminalTabId of terminalTabIds) {
    const current = currentBounds[terminalTabId]
    const width = current?.width ?? PANE_CANVAS_DEFAULT_WIDTH
    const height = current?.height ?? PANE_CANVAS_DEFAULT_HEIGHT
    if (x > PANE_CANVAS_GAP && x + width > rightEdge) {
      x = PANE_CANVAS_GAP
      y += rowHeight + PANE_CANVAS_GAP
      rowHeight = 0
    }
    arranged[terminalTabId] = { x, y, width, height }
    x += width + PANE_CANVAS_GAP
    rowHeight = Math.max(rowHeight, height)
  }
  return arranged
}

export function createPaneCanvasWorkspaceState(
  terminalTabIds: readonly string[],
  viewportWidth?: number
): PaneCanvasWorkspaceState {
  return {
    version: 2,
    mode: 'split',
    boundsByTerminalTabId: arrangePaneCanvasBounds(terminalTabIds, viewportWidth),
    preferences: { ...DEFAULT_PREFERENCES }
  }
}

export function reconcilePaneCanvasWorkspaceState(
  state: PaneCanvasWorkspaceState,
  terminalTabIds: readonly string[],
  viewportWidth?: number
): PaneCanvasWorkspaceState {
  const arranged = arrangePaneCanvasBounds(terminalTabIds, viewportWidth)
  const boundsByTerminalTabId: Record<string, PaneCanvasBounds> = {}
  for (const terminalTabId of terminalTabIds) {
    const retained = state.boundsByTerminalTabId[terminalTabId]
    if (retained) {
      boundsByTerminalTabId[terminalTabId] = normalizeBounds(retained, arranged[terminalTabId])
    }
  }
  for (const terminalTabId of terminalTabIds) {
    if (boundsByTerminalTabId[terminalTabId]) {
      continue
    }
    const arrangedBounds = arranged[terminalTabId]
    boundsByTerminalTabId[terminalTabId] = state.preferences.preventOverlap
      ? resolvePaneCanvasDrop(arrangedBounds, Object.values(boundsByTerminalTabId))
      : arrangedBounds
  }
  return { ...state, boundsByTerminalTabId }
}

export function paneCanvasStorageKey(ownerKey: string): string {
  return `${PANE_CANVAS_STORAGE_PREFIX}${encodeURIComponent(ownerKey)}`
}

export function readPaneCanvasWorkspaceState(
  storage: Pick<Storage, 'getItem'>,
  ownerKey: string,
  terminalTabIds: readonly string[]
): PaneCanvasWorkspaceState {
  const fallback = createPaneCanvasWorkspaceState(terminalTabIds)
  try {
    const raw = storage.getItem(paneCanvasStorageKey(ownerKey))
    if (!raw) {
      return fallback
    }
    const parsed = JSON.parse(raw) as Partial<PaneCanvasWorkspaceState>
    const parsedPreferences: Partial<PaneCanvasPreferences> =
      parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : {}
    const state: PaneCanvasWorkspaceState = {
      version: 2,
      mode: parsed.mode === 'canvas' ? 'canvas' : 'split',
      boundsByTerminalTabId:
        parsed.boundsByTerminalTabId && typeof parsed.boundsByTerminalTabId === 'object'
          ? parsed.boundsByTerminalTabId
          : {},
      preferences: {
        snap:
          typeof parsedPreferences.snap === 'boolean'
            ? parsedPreferences.snap
            : DEFAULT_PREFERENCES.snap,
        preventOverlap:
          typeof parsedPreferences.preventOverlap === 'boolean'
            ? parsedPreferences.preventOverlap
            : DEFAULT_PREFERENCES.preventOverlap
      }
    }
    return reconcilePaneCanvasWorkspaceState(state, terminalTabIds)
  } catch {
    return fallback
  }
}

export function writePaneCanvasWorkspaceState(
  storage: Pick<Storage, 'setItem'>,
  ownerKey: string,
  state: PaneCanvasWorkspaceState
): void {
  try {
    storage.setItem(paneCanvasStorageKey(ownerKey), JSON.stringify(state))
  } catch {
    // Why: blocked local storage should leave Canvas usable for the current session.
  }
}

function rangesOverlapOrNear(startA: number, endA: number, startB: number, endB: number): boolean {
  const proximity = PANE_CANVAS_GAP + LOCAL_EDGE_SNAP_THRESHOLD
  return startA < endB + proximity && endA + proximity > startB
}

function nearestWithinThreshold(value: number, candidates: readonly number[]): number {
  let nearest = value
  let nearestDelta = LOCAL_EDGE_SNAP_THRESHOLD + 1
  for (const candidate of candidates) {
    const delta = Math.abs(candidate - value)
    if (delta <= LOCAL_EDGE_SNAP_THRESHOLD && delta < nearestDelta) {
      nearest = candidate
      nearestDelta = delta
    }
  }
  return nearest
}

function snapToGrid(value: number): number {
  return Math.round(value / PANE_CANVAS_GRID_SIZE) * PANE_CANVAS_GRID_SIZE
}

export function snapPaneCanvasBounds(
  bounds: PaneCanvasBounds,
  otherBounds: readonly PaneCanvasBounds[],
  mode: 'move' | 'resize'
): PaneCanvasBounds {
  let next = {
    x: Math.max(0, snapToGrid(bounds.x)),
    y: Math.max(0, snapToGrid(bounds.y)),
    width: Math.max(PANE_CANVAS_MIN_WIDTH, snapToGrid(bounds.width)),
    height: Math.max(PANE_CANVAS_MIN_HEIGHT, snapToGrid(bounds.height))
  }

  if (mode === 'move') {
    const xCandidates: number[] = []
    const yCandidates: number[] = []
    for (const other of otherBounds) {
      if (rangesOverlapOrNear(next.y, next.y + next.height, other.y, other.y + other.height)) {
        xCandidates.push(
          other.x,
          other.x + other.width - next.width,
          other.x - next.width - PANE_CANVAS_GAP,
          other.x + other.width + PANE_CANVAS_GAP
        )
      }
      if (rangesOverlapOrNear(next.x, next.x + next.width, other.x, other.x + other.width)) {
        yCandidates.push(
          other.y,
          other.y + other.height - next.height,
          other.y - next.height - PANE_CANVAS_GAP,
          other.y + other.height + PANE_CANVAS_GAP
        )
      }
    }
    next = {
      ...next,
      x: Math.max(0, nearestWithinThreshold(next.x, xCandidates)),
      y: Math.max(0, nearestWithinThreshold(next.y, yCandidates))
    }
    return next
  }

  const rightCandidates: number[] = []
  const bottomCandidates: number[] = []
  for (const other of otherBounds) {
    if (rangesOverlapOrNear(next.y, next.y + next.height, other.y, other.y + other.height)) {
      rightCandidates.push(other.x - PANE_CANVAS_GAP, other.x + other.width)
    }
    if (rangesOverlapOrNear(next.x, next.x + next.width, other.x, other.x + other.width)) {
      bottomCandidates.push(other.y - PANE_CANVAS_GAP, other.y + other.height)
    }
  }
  const right = nearestWithinThreshold(next.x + next.width, rightCandidates)
  const bottom = nearestWithinThreshold(next.y + next.height, bottomCandidates)
  return {
    ...next,
    width: Math.max(PANE_CANVAS_MIN_WIDTH, right - next.x),
    height: Math.max(PANE_CANVAS_MIN_HEIGHT, bottom - next.y)
  }
}

function boundsOverlap(
  candidate: PaneCanvasBounds,
  other: PaneCanvasBounds,
  gap = PANE_CANVAS_GAP
): boolean {
  return !(
    candidate.x + candidate.width + gap <= other.x ||
    other.x + other.width + gap <= candidate.x ||
    candidate.y + candidate.height + gap <= other.y ||
    other.y + other.height + gap <= candidate.y
  )
}

/** Finds the nearest clear position at or below/right of the requested drop.
 *  Why: distant panes must never pull a dropped pane up or inward. */
export function resolvePaneCanvasDrop(
  requested: PaneCanvasBounds,
  otherBounds: readonly PaneCanvasBounds[]
): PaneCanvasBounds {
  const queue: PaneCanvasBounds[] = [requested]
  const seen = new Set<string>()
  const maxAttempts = Math.max(64, otherBounds.length * otherBounds.length * 4)
  let attempts = 0

  while (queue.length > 0 && attempts < maxAttempts) {
    queue.sort(
      (left, right) =>
        (left.x - requested.x) ** 2 +
        (left.y - requested.y) ** 2 -
        ((right.x - requested.x) ** 2 + (right.y - requested.y) ** 2)
    )
    const candidate = queue.shift()!
    const key = `${candidate.x}:${candidate.y}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    attempts += 1
    const collisions = otherBounds.filter((other) => boundsOverlap(candidate, other))
    if (collisions.length === 0) {
      return candidate
    }
    for (const collision of collisions) {
      queue.push(
        {
          ...candidate,
          x: Math.max(candidate.x, collision.x + collision.width + PANE_CANVAS_GAP)
        },
        {
          ...candidate,
          y: Math.max(candidate.y, collision.y + collision.height + PANE_CANVAS_GAP)
        }
      )
    }
  }

  const bottom = otherBounds.reduce(
    (maximum, bounds) => Math.max(maximum, bounds.y + bounds.height),
    requested.y
  )
  return { ...requested, y: bottom + PANE_CANVAS_GAP }
}
