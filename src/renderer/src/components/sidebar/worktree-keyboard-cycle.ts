import type { WorktreeNavHistoryEntry } from '@/store/slices/worktree-nav-history'
import type { HostSectionRow } from './host-section-rows'
import type { PinnedWorktreeDisplayPolicy, WorktreeRow } from './worktree-list-groups'
import { getPreferredWorktreeRows } from './worktree-sidebar-row-preference'

/** Worktree ids in sidebar order, taken from the rows the sidebar actually
 *  rendered, so collapsed groups and collapsed host sections drop out on their own. */
export function getCyclableWorktreeIds(
  rows: readonly HostSectionRow[],
  pinnedDisplayPolicy: PinnedWorktreeDisplayPolicy
): string[] {
  // Why item-only: folder workspaces render as their own row type and are not
  // activatable through activateAndRevealWorktree, so cycling has never included them.
  const itemRows = rows.filter((row): row is WorktreeRow => row.type === 'item')
  const ids: string[] = []
  const seen = new Set<string>()
  for (const row of getPreferredWorktreeRows(itemRows, pinnedDisplayPolicy)) {
    if (seen.has(row.worktree.id)) {
      continue
    }
    seen.add(row.worktree.id)
    ids.push(row.worktree.id)
  }
  return ids
}

// Why: history entries share their type with page sentinels, and object entries are task details.
function historyEntryWorkspaceId(entry: WorktreeNavHistoryEntry | undefined): string | null {
  if (typeof entry !== 'string' || entry === 'tasks' || entry === 'automations') {
    return null
  }
  return entry
}

/** Pick the row cycling steps from. Closing a workspace's last tab clears the selection
 *  (landing fallback), so fall back to the nav-history cursor — otherwise every keypress
 *  after a close re-enters the sidebar from its end instead of resuming where the user was. */
export function resolveCycleAnchorWorktreeId(args: {
  activeWorktreeId: string | null
  navHistory: readonly WorktreeNavHistoryEntry[]
  navHistoryIndex: number
  worktreeIds: readonly string[]
}): string | null {
  const { activeWorktreeId, navHistory, navHistoryIndex } = args
  // Why pass an uncyclable selection through: it means the row sits in a collapsed
  // group, which resolveCycledWorktreeId answers by entering from the far end.
  if (activeWorktreeId !== null) {
    return activeWorktreeId
  }
  const cyclable = new Set(args.worktreeIds)
  // Why not past the cursor: entries ahead of it are the goForward branch, not where the user is.
  for (let index = Math.min(navHistoryIndex, navHistory.length - 1); index >= 0; index--) {
    const workspaceId = historyEntryWorkspaceId(navHistory[index])
    if (workspaceId !== null && cyclable.has(workspaceId)) {
      return workspaceId
    }
  }
  return null
}

/** Pick the worktree that `worktree.navigateUp` / `worktree.navigateDown` moves
 *  to, cycling within the worktrees the sidebar is currently showing. */
export function resolveCycledWorktreeId(args: {
  worktreeIds: readonly string[]
  anchorWorktreeId: string | null
  direction: 'up' | 'down'
}): string | null {
  const { worktreeIds, direction } = args
  if (worktreeIds.length === 0) {
    return null
  }

  const currentIndex = args.anchorWorktreeId ? worktreeIds.indexOf(args.anchorWorktreeId) : -1
  if (currentIndex === -1) {
    // Why: the anchor can sit inside a collapsed group, so it is absent from the
    // cyclable list; enter from the end the keypress points away from.
    return (direction === 'down' ? worktreeIds[0] : worktreeIds.at(-1)) ?? null
  }

  const step = direction === 'down' ? 1 : -1
  const nextIndex = (currentIndex + step + worktreeIds.length) % worktreeIds.length
  return worktreeIds[nextIndex] ?? null
}
