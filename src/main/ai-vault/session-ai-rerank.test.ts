import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { rankAiVaultSessionsWithModel } from './session-ai-rerank'

vi.mock('../text-generation/commit-message-text-generation', () => ({
  resolveCommitMessageSettings: vi.fn(),
  generateTextFromPrompt: vi.fn()
}))

const { resolveCommitMessageSettings, generateTextFromPrompt } =
  await import('../text-generation/commit-message-text-generation')

const resolveMock = vi.mocked(resolveCommitMessageSettings)
const generateMock = vi.mocked(generateTextFromPrompt)

const cards = [
  {
    id: 'claude:1',
    title: 'Linux pairing',
    agent: 'claude',
    cwd: '/repo',
    branch: 'fix',
    model: 'sonnet',
    preview: 'pairing flakes'
  },
  {
    id: 'codex:2',
    title: 'Wizard',
    agent: 'codex',
    cwd: '/repo',
    branch: 'main',
    model: 'gpt',
    preview: 'onboarding'
  }
]

describe('rankAiVaultSessionsWithModel', () => {
  beforeEach(() => {
    resolveMock.mockReset()
    generateMock.mockReset()
  })

  it('reranks with the existing source-control AI path', async () => {
    resolveMock.mockReturnValue({
      ok: true,
      params: {
        agentId: 'claude',
        model: 'claude-sonnet-4-5'
      }
    })
    generateMock.mockResolvedValue({
      success: true,
      message: '["codex:2","claude:1"]',
      agentLabel: 'Claude'
    })

    await expect(
      rankAiVaultSessionsWithModel({ query: 'onboarding wizard', cards }, {} as GlobalSettings)
    ).resolves.toEqual({
      ok: true,
      rankedIds: ['codex:2', 'claude:1'],
      usedModel: true,
      agentLabel: 'Claude'
    })
    expect(generateMock).toHaveBeenCalledOnce()
  })

  it('falls back to lexical order when source-control AI is not configured', async () => {
    resolveMock.mockReturnValue({ ok: false, error: 'Choose an agent' })

    await expect(
      rankAiVaultSessionsWithModel({ query: 'pairing', cards }, {} as GlobalSettings)
    ).resolves.toEqual({
      ok: true,
      rankedIds: ['claude:1', 'codex:2'],
      usedModel: false
    })
    expect(generateMock).not.toHaveBeenCalled()
  })
})
