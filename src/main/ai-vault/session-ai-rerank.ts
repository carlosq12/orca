import { homedir } from 'os'
import type { GlobalSettings } from '../../shared/global-settings-types'
import {
  buildAiVaultRerankPrompt,
  parseAiVaultRerankOutput,
  type AiVaultRankSessionsArgs,
  type AiVaultRankSessionsResult
} from '../../shared/ai-vault-session-ai-query'
import {
  generateTextFromPrompt,
  resolveCommitMessageSettings
} from '../text-generation/commit-message-text-generation'

export async function rankAiVaultSessionsWithModel(
  args: AiVaultRankSessionsArgs,
  settings: GlobalSettings
): Promise<AiVaultRankSessionsResult> {
  const fallbackIds = args.cards.map((card) => card.id)
  if (args.cards.length === 0) {
    return { ok: true, rankedIds: [], usedModel: false }
  }

  const resolved = resolveCommitMessageSettings(settings)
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
