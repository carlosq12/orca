import { rmSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAiVaultTestSession } from '../../shared/ai-vault-session-test-session'
import { AiVaultSessionMessageFtsStore } from './session-message-fts-store'

const tempDirs: string[] = []

afterEach(() => {
  for (const directory of tempDirs.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

async function writeTranscript(lines: string[]): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'ai-vault-msg-fts-'))
  tempDirs.push(directory)
  const filePath = join(directory, 'session.jsonl')
  await writeFile(filePath, `${lines.join('\n')}\n`, 'utf-8')
  return filePath
}

async function createStore(): Promise<AiVaultSessionMessageFtsStore> {
  const directory = await mkdtemp(join(tmpdir(), 'ai-vault-msg-fts-db-'))
  tempDirs.push(directory)
  return AiVaultSessionMessageFtsStore.open(join(directory, 'messages.sqlite'))
}

describe('AiVaultSessionMessageFtsStore', () => {
  it('matches CJK and code substrings and jumps to the message offset', async () => {
    const filePath = await writeTranscript([
      JSON.stringify({
        type: 'user',
        message: { content: '请生成二维码 and keep useEffect( in the hook' }
      }),
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: 'I will add the QR helper' },
            {
              type: 'tool_use',
              id: 't1',
              name: 'Bash',
              input: { command: 'echo tool-secret-only' }
            }
          ]
        }
      })
    ])
    const session = createAiVaultTestSession({
      id: 'claude:cjk',
      title: 'QR helper',
      filePath
    })
    const store = await createStore()
    expect(await store.sync([session])).toEqual({ upserted: 1, deleted: 0 })
    expect(await store.sync([session])).toEqual({ upserted: 0, deleted: 0 })

    const cjk = store.search({
      query: '二维码',
      searchScope: 'fullWithoutTools',
      sessionIds: [session.id]
    })
    expect(cjk.degraded).toBe(false)
    expect(cjk.matchedIds).toEqual(['claude:cjk'])
    expect(cjk.hits[0]?.snippet).toContain('二维码')
    expect(cjk.hits[0]?.jump.messageId).toEqual(expect.any(Number))
    expect(cjk.hits[0]?.jump.lineNumber).toBe(1)
    expect(cjk.hits[0]?.jump.byteOffset).toBe(0)
    expect(cjk.hits[0]?.jump.sessionId).toBe('claude:cjk')
    expect(cjk.hits[0]?.jump.filePath).toBe(filePath)
    expect(cjk.hits[0]?.jump.matchLength).toBe(3)

    const code = store.search({
      query: 'useEffect(',
      searchScope: 'user',
      sessionIds: [session.id]
    })
    expect(code.matchedIds).toEqual(['claude:cjk'])
    expect(code.hits[0]?.jump.matchLength).toBe('useEffect('.length)

    const toolOnly = store.search({
      query: 'tool-secret-only',
      searchScope: 'fullWithoutTools',
      sessionIds: [session.id]
    })
    expect(toolOnly.matchedIds).toEqual([])

    const toolFull = store.search({
      query: 'tool-secret-only',
      searchScope: 'full',
      sessionIds: [session.id]
    })
    expect(toolFull.matchedIds).toEqual(['claude:cjk'])
    store.close()
  })

  it('falls back to LIKE for queries shorter than 3 code points', async () => {
    const filePath = await writeTranscript([
      JSON.stringify({ type: 'user', message: { content: 'QR helper ab' } })
    ])
    const session = createAiVaultTestSession({ id: 'claude:short', filePath })
    const store = await createStore()
    await store.sync([session])
    const result = store.search({
      query: 'ab',
      searchScope: 'user',
      sessionIds: [session.id]
    })
    expect(result.degraded).toBe(true)
    expect(result.matchedIds).toEqual(['claude:short'])
    store.close()
  })
})
