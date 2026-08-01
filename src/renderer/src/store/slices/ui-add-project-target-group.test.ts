import { createStore, type StoreApi } from 'zustand/vanilla'
import { describe, expect, it, vi } from 'vitest'
import { createUISlice } from './ui'
import { createWorktreeNavHistorySlice } from './worktree-nav-history'
import { createSettingsSearchState } from './settings-search-state'
import type { AppState } from '../types'

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }))

function createUIStore(): StoreApi<AppState> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return createStore<any>()((...args: any[]) => ({
    repos: [],
    worktreesByRepo: {},
    rightSidebarOpen: false,
    rightSidebarWidth: 280,
    markdownTocPanelWidth: 240,
    combinedDiffFileTreeWidth: 256,
    rightSidebarTab: 'explorer',
    rightSidebarExplorerView: 'files',
    ...createSettingsSearchState(args[0]),
    ...createWorktreeNavHistorySlice(...(args as Parameters<typeof createWorktreeNavHistorySlice>)),
    ...createUISlice(...(args as Parameters<typeof createUISlice>))
  })) as unknown as StoreApi<AppState>
}

describe('createUISlice addProjectTargetGroupId', () => {
  it('starts with no target group', () => {
    expect(createUIStore().getState().addProjectTargetGroupId).toBeNull()
  })

  it('stores the target group when add-repo opens with one', () => {
    const store = createUIStore()

    store.getState().openModal('add-repo', { targetProjectGroupId: 'group-1' })

    expect(store.getState().addProjectTargetGroupId).toBe('group-1')
  })

  it('clears a stale target group when add-repo opens without one', () => {
    const store = createUIStore()
    store.getState().openModal('add-repo', { targetProjectGroupId: 'group-1' })
    store.getState().closeModal()

    store.getState().openModal('add-repo')

    expect(store.getState().addProjectTargetGroupId).toBeNull()
  })

  it('ignores a non-string target group', () => {
    const store = createUIStore()

    store.getState().openModal('add-repo', { targetProjectGroupId: 42 })

    expect(store.getState().addProjectTargetGroupId).toBeNull()
  })

  // Why: AddRepoSteps hands a non-git remote path off to confirm-non-git-folder,
  // which replaces modalData; the target group has to survive that handoff.
  it('keeps the target group when the flow hands off to another modal', () => {
    const store = createUIStore()
    store.getState().openModal('add-repo', { targetProjectGroupId: 'group-1' })

    store.getState().closeModal()
    store.getState().openModal('confirm-non-git-folder', { folderPath: '/tmp/example' })

    expect(store.getState().addProjectTargetGroupId).toBe('group-1')
  })
})
