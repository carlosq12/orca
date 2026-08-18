import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAiVaultTestSession } from '../../shared/ai-vault-session-test-session'
import { AiVaultSessionFtsStore } from './session-search-store'

let tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true })
  }
  tempDirs = []
})

function createStore(): AiVaultSessionFtsStore {
  const dir = mkdtempSync(join(tmpdir(), 'orca-ai-vault-fts-'))
  tempDirs.push(dir)
  return new AiVaultSessionFtsStore(join(dir, 'index.sqlite'))
}

describe('AiVaultSessionFtsStore', () => {
  it('indexes searchable text and updates incrementally', () => {
    const store = createStore()
    const first = createAiVaultTestSession({
      id: 'claude:1',
      title: 'Fix Linux pairing'
    })
    const extra = createAiVaultTestSession({
      id: 'codex:2',
      agent: 'codex',
      title: 'Onboarding wizard'
    })

    expect(store.sync([first, extra])).toEqual({ upserted: 2, deleted: 0 })
    expect(store.sync([first, extra])).toEqual({ upserted: 0, deleted: 0 })
    expect(store.query(['pairing', 'linux'])).toEqual(['claude:1'])

    const renamed = {
      ...first,
      title: 'Repair Windows pairing',
      modifiedAt: '2026-05-02T00:00:00.000Z'
    }
    expect(store.sync([renamed])).toEqual({ upserted: 1, deleted: 1 })
    expect(store.query(['windows'])).toEqual(['claude:1'])
    expect(store.query(['wizard'])).toEqual([])
    store.close()
  })
})
