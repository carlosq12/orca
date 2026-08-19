import { homedir } from 'os'
import { getCommitMessageModelDiscoveryHostKey } from '../../shared/commit-message-host-key'
import type { GlobalSettings } from '../../shared/global-settings-types'
import type { Repo } from '../../shared/repo-types'
import {
  buildAiVaultRerankPrompt,
  parseAiVaultRerankOutput,
  type AiVaultRankSessionsArgs,
  type AiVaultRankSessionsResult
} from '../../shared/ai-vault-session-ai-query'
import {
  generateTextFromPrompt,
  resolveBranchNameGenerationParams
} from '../text-generation/commit-message-text-generation'

export function resolveAiVaultSessionSearchGenerationParams(
  settings: GlobalSettings,
  repo?: Pick<Repo, 'sourceControlAi' | 'connectionId'> | null
): ReturnType<typeof resolveBranchNameGenerationParams> {
  const hostKey = getCommitMessageModelDiscoveryHostKey(repo?.connectionId ?? null)
  // Why: Session History AI search must use the same branchName resolver as
  // auto-rename (`resolveBranchNameGenerationParams`), including repo overrides.
  return resolveBranchNameGenerationParams(settings, hostKey, repo)
}

export async function rankAiVaultSessionsWithModel(
  args: AiVaultRankSessionsArgs,
  settings: GlobalSettings,
  repo?: Pick<Repo, 'sourceControlAi' | 'connectionId'> | null
): Promise<AiVaultRankSessionsResult> {
  const fallbackIds = args.cards.map((card) => card.id)
  if (args.cards.length === 0) {
    return { ok: true, rankedIds: [], usedModel: false }
  }

  const resolved = resolveAiVaultSessionSearchGenerationParams(settings, repo)
  if (!resolved.ok) {
    return { ok: true, rankedIds: fallbackIds, usedModel: false }
  }

  const generated = await generateTextFromPrompt(
    buildAiVaultRerankPrompt(args.query, args.cards),
    resolved.params,
    { kind: 'local', cwd: homedir() }
  )
  if (!generated.success) {
    return {
      ok: false,
      error: generated.error,
      usedModel: false,
      rankedIds: fallbackIds
    }
  }

  return {
    ok: true,
    rankedIds: parseAiVaultRerankOutput(generated.message, fallbackIds),
    usedModel: true,
    agentLabel: generated.agentLabel
  }
}
