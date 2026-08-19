import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  searchAiVaultSessionsWithAi,
  type AiVaultAiSearchResult
} from '../../../../shared/ai-vault-session-ai-query'
import {
  filterAiVaultSessions,
  type AiVaultSessionFilterState
} from '../../../../shared/ai-vault-session-filters'
import { AiVaultSessionSearchIndex } from '../../../../shared/ai-vault-session-index'
import type { AiVaultSession } from '../../../../shared/ai-vault-types'

export function useAiVaultSessionSearch(args: {
  sessions: readonly AiVaultSession[]
  filters: AiVaultSessionFilterState
  repoId?: string | null
}): {
  filteredSessions: AiVaultSession[]
  aiLoading: boolean
  aiError: string | null
  usedModel: boolean
  runAiSearch: () => Promise<void>
} {
  const { sessions, filters, repoId } = args
  const indexRef = useRef(new AiVaultSessionSearchIndex())
  const [aiResult, setAiResult] = useState<AiVaultAiSearchResult | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  useEffect(() => {
    indexRef.current.sync(sessions, {
      sessionProjectById: filters.sessionProjectById,
      projectLabelByKey: filters.projectLabelByKey
    })
  }, [filters.projectLabelByKey, filters.sessionProjectById, sessions])

  // Why: keystrokes must filter the in-panel list immediately; AI ranking is opt-in via runAiSearch.
  const lexicalSessions = useMemo(
    () =>
      filterAiVaultSessions(sessions, filters, {
        index: indexRef.current
      }),
    [filters, sessions]
  )

  useEffect(() => {
    setAiResult(null)
    setAiError(null)
  }, [
    filters.agents,
    filters.hideEmptySessions,
    filters.hosts,
    filters.query,
    filters.scope,
    filters.sort,
    filters.timeRange,
    sessions
  ])

  const runAiSearch = useCallback(async () => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    setAiLoading(true)
    setAiError(null)
    try {
      const result = await searchAiVaultSessionsWithAi({
        sessions,
        filters,
        options: { index: indexRef.current },
        rerank: async (query, cards) => {
          const ranked = await window.api.aiVault.rankSessions({ query, cards, repoId })
          if (!ranked.ok && ranked.error) {
            throw new Error(ranked.error)
          }
          return ranked.rankedIds
        }
      })
      if (requestIdRef.current === requestId) {
        setAiResult(result)
      }
    } catch (error) {
      if (requestIdRef.current === requestId) {
        setAiError(error instanceof Error ? error.message : String(error))
      }
    } finally {
      if (requestIdRef.current === requestId) {
        setAiLoading(false)
      }
    }
  }, [filters, repoId, sessions])

  return {
    filteredSessions: aiResult?.sessions ?? lexicalSessions,
    aiLoading,
    aiError,
    usedModel: aiResult?.usedModel ?? false,
    runAiSearch
  }
}
