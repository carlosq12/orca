// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAiVaultTestSession } from '../../../../shared/ai-vault-session-test-session'
import type { AiVaultSessionFilterState } from '../../../../shared/ai-vault-session-filters'
import { useAiVaultSessionSearch } from './use-ai-vault-session-search'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rankSessions = vi.fn()
const sessions = [
  createAiVaultTestSession({
    id: 'claude:1',
    title: 'Linux pairing notes'
  }),
  createAiVaultTestSession({
    id: 'claude:2',
    title: 'Windows path quoting'
  })
]
const agents = ['claude'] as const
const activeWorktreePaths: string[] = []

type HookState = ReturnType<typeof useAiVaultSessionSearch>

let latestState: HookState | null = null
const roots: Root[] = []

function HookProbe({ query }: { query: string }): null {
  const filters: AiVaultSessionFilterState = {
    query,
    agents,
    scope: 'all',
    sort: 'updated',
    activeWorktreePaths,
    hideEmptySessions: true
  }
  latestState = useAiVaultSessionSearch({
    sessions,
    filters,
    repoId: 'repo-1'
  })
  return null
}

async function renderHookProbe(query: string): Promise<Root> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push(root)
  await act(async () => {
    root.render(<HookProbe query={query} />)
  })
  return root
}

async function rerenderHookProbe(root: Root, query: string): Promise<void> {
  await act(async () => {
    root.render(<HookProbe query={query} />)
  })
}

function hookState(): HookState {
  if (!latestState) {
    throw new Error('Hook state has not been rendered')
  }
  return latestState
}

describe('useAiVaultSessionSearch live filter', () => {
  const originalApi = window.api

  beforeEach(() => {
    latestState = null
    rankSessions.mockReset()
    rankSessions.mockResolvedValue({ ok: true, rankedIds: ['claude:2'], usedModel: true })
    window.api = {
      ...originalApi,
      aiVault: {
        ...originalApi?.aiVault,
        rankSessions
      }
    } as typeof window.api
  })

  afterEach(() => {
    roots.splice(0).forEach((root) => {
      act(() => root.unmount())
    })
    document.body.replaceChildren()
    window.api = originalApi
  })

  it('filters the in-panel list from the local index as the query changes', async () => {
    const root = await renderHookProbe('')
    expect(hookState().filteredSessions.map((session) => session.id)).toEqual([
      'claude:1',
      'claude:2'
    ])

    await rerenderHookProbe(root, 'pairing')

    expect(hookState().filteredSessions.map((session) => session.id)).toEqual(['claude:1'])
    expect(rankSessions).not.toHaveBeenCalled()
    expect(hookState().usedModel).toBe(false)
  })

  it('ranks the current in-panel query only when AI search is requested', async () => {
    await renderHookProbe('windows')
    expect(hookState().filteredSessions.map((session) => session.id)).toEqual(['claude:2'])
    expect(rankSessions).not.toHaveBeenCalled()

    await act(async () => {
      await hookState().runAiSearch()
    })

    expect(rankSessions).toHaveBeenCalledTimes(1)
    expect(rankSessions.mock.calls[0]?.[0]).toMatchObject({
      query: 'windows',
      repoId: 'repo-1'
    })
    expect(hookState().filteredSessions.map((session) => session.id)).toEqual(['claude:2'])
    expect(hookState().usedModel).toBe(true)
  })
})
