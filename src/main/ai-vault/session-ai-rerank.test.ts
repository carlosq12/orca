import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../shared/global-settings-types'
import {
  rankAiVaultSessionsWithModel,
  resolveAiVaultSessionSearchGenerationParams
} from './session-ai-rerank'

vi.mock('../text-generation/commit-message-text-generation', () => ({
  resolveBranchNameGenerationParams: vi.fn(),
  generateTextFromPrompt: vi.fn()
}))

const { resolveBranchNameGenerationParams, generateTextFromPrompt } =
  await import('../text-generation/commit-message-text-generation')

const resolveMock = vi.mocked(resolveBranchNameGenerationParams)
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

  it('reranks with the branchName auto-rename generation params', async () => {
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
      rankAiVaultSessionsWithModel({ query: 'onboarding wizard', cards }, {} as GlobalSettings, {
        connectionId: null,
        sourceControlAi: { customAgentCommand: 'repo-agent {prompt}' }
      })
    ).resolves.toEqual({
      ok: true,
      rankedIds: ['codex:2', 'claude:1'],
      usedModel: true,
      agentLabel: 'Claude'
    })
    expect(resolveMock).toHaveBeenCalledWith(
      expect.anything(),
      'local',
      expect.objectContaining({ sourceControlAi: { customAgentCommand: 'repo-agent {prompt}' } })
    )
    expect(generateMock).toHaveBeenCalledOnce()
  })

  it('falls back to lexical order when branchName rename AI is not configured', async () => {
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

describe('resolveAiVaultSessionSearchGenerationParams', () => {
  it('delegates to the shared branchName generation helper', () => {
    resolveMock.mockReturnValue({
      ok: true,
      params: { agentId: 'codex', model: 'gpt-5.4' }
    })
    const settings = {} as GlobalSettings
    const repo = { connectionId: 'ssh-1', sourceControlAi: { enabled: true } }

    expect(resolveAiVaultSessionSearchGenerationParams(settings, repo)).toEqual({
      ok: true,
      params: { agentId: 'codex', model: 'gpt-5.4' }
    })
    expect(resolveMock).toHaveBeenCalledWith(settings, 'ssh:ssh-1', repo)
  })
})
