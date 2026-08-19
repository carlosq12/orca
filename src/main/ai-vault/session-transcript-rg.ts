import { createReadStream } from 'fs'
import { readFile } from 'fs/promises'
import { createInterface } from 'readline'
import {
  AI_VAULT_SESSION_RG_MAX_TARGETS,
  AI_VAULT_SESSION_RG_TIMEOUT_MS,
  aiVaultSessionRgTargets,
  buildAiVaultSessionRgArgs
} from '../../shared/ai-vault-session-rg-args'
import type {
  AiVaultRgSearchScope,
  AiVaultSearchSessionsArgs,
  AiVaultSearchSessionsResult
} from '../../shared/ai-vault-session-search-scope'
import { transcriptLineMatchesSearchScope } from '../../shared/ai-vault-session-transcript-scope'
import type { AiVaultSession } from '../../shared/ai-vault-types'
import { wslAwareSpawn } from '../git/runner'
import { checkRgAvailable } from '../ipc/rg-availability'
import { parseWslPath } from '../wsl'

export async function searchAiVaultSessionsWithRg(
  args: AiVaultSearchSessionsArgs,
  sessionsById: ReadonlyMap<string, AiVaultSession>
): Promise<AiVaultSearchSessionsResult> {
  const query = args.query.trim()
  if (!query) {
    return { matchedIds: [], usedRg: false, truncated: false }
  }

  const candidates: AiVaultSession[] = []
  const targets: string[] = []
  const sessionIdsByTarget = new Map<string, Set<string>>()
  for (const sessionId of args.sessionIds.slice(0, AI_VAULT_SESSION_RG_MAX_TARGETS)) {
    const session = sessionsById.get(sessionId)
    if (!session) {
      continue
    }
    const sessionTargets = aiVaultSessionRgTargets(session)
    if (sessionTargets.length === 0) {
      continue
    }
    candidates.push(session)
    for (const target of sessionTargets) {
      targets.push(target)
      const owners = sessionIdsByTarget.get(target) ?? new Set<string>()
      owners.add(session.id)
      sessionIdsByTarget.set(target, owners)
    }
  }

  if (targets.length === 0) {
    return { matchedIds: [], usedRg: false, truncated: false }
  }

  const rgAvailable = await checkRgAvailable(parentDirectory(targets[0] ?? '.'))
  if (!rgAvailable) {
    return { matchedIds: [], usedRg: false, truncated: false }
  }

  const matchedPaths = await runAiVaultSessionRg(query, uniquePaths(targets))
  const matchedIds = new Set<string>()
  for (const matchedPath of matchedPaths.paths) {
    const owners =
      sessionIdsByTarget.get(matchedPath) ?? sessionIdsByTarget.get(normalizePath(matchedPath))
    if (!owners) {
      for (const [target, ids] of sessionIdsByTarget) {
        if (pathsReferToSameFile(target, matchedPath)) {
          for (const id of ids) {
            matchedIds.add(id)
          }
        }
      }
      continue
    }
    for (const id of owners) {
      matchedIds.add(id)
    }
  }

  if (args.searchScope === 'full') {
    return {
      matchedIds: [...matchedIds],
      usedRg: true,
      truncated: matchedPaths.truncated || args.sessionIds.length > AI_VAULT_SESSION_RG_MAX_TARGETS
    }
  }

  const scopedIds: string[] = []
  for (const session of candidates) {
    if (!matchedIds.has(session.id)) {
      continue
    }
    if (await sessionMatchesRgScope(session, query, args.searchScope)) {
      scopedIds.push(session.id)
    }
  }
  return {
    matchedIds: scopedIds,
    usedRg: true,
    truncated: matchedPaths.truncated || args.sessionIds.length > AI_VAULT_SESSION_RG_MAX_TARGETS
  }
}

export async function sessionMatchesRgScope(
  session: Pick<AiVaultSession, 'agent' | 'filePath'>,
  query: string,
  searchScope: AiVaultRgSearchScope
): Promise<boolean> {
  for (const filePath of aiVaultSessionRgTargets(session)) {
    if (await fileMatchesRgScope(filePath, query, searchScope)) {
      return true
    }
  }
  return false
}

async function fileMatchesRgScope(
  filePath: string,
  query: string,
  searchScope: AiVaultRgSearchScope
): Promise<boolean> {
  try {
    if (filePath.endsWith('.json') && !filePath.endsWith('.jsonl')) {
      const raw = await readFile(filePath, 'utf-8')
      return transcriptLineMatchesSearchScope(raw, query, searchScope)
    }
    const lines = createInterface({
      input: createReadStream(filePath, { encoding: 'utf-8' }),
      crlfDelay: Infinity
    })
    for await (const line of lines) {
      if (transcriptLineMatchesSearchScope(line, query, searchScope)) {
        lines.close()
        return true
      }
    }
  } catch {
    return false
  }
  return false
}

async function runAiVaultSessionRg(
  query: string,
  targets: readonly string[]
): Promise<{ paths: string[]; truncated: boolean }> {
  const localTargets = targets.filter((target) => !parseWslPath(target))
  const wslTargets = targets.filter((target) => parseWslPath(target))
  const [local, wsl] = await Promise.all([
    localTargets.length > 0 ? spawnSessionRg(query, localTargets) : emptyRgResult(),
    wslTargets.length > 0 ? spawnSessionRg(query, wslTargets) : emptyRgResult()
  ])
  return {
    paths: [...local.paths, ...wsl.paths],
    truncated: local.truncated || wsl.truncated
  }
}

function emptyRgResult(): Promise<{ paths: string[]; truncated: boolean }> {
  return Promise.resolve({ paths: [], truncated: false })
}

function spawnSessionRg(
  query: string,
  targets: readonly string[]
): Promise<{ paths: string[]; truncated: boolean }> {
  return new Promise((resolve) => {
    const cwd = parentDirectory(targets[0] ?? '.')
    const child = wslAwareSpawn('rg', buildAiVaultSessionRgArgs(query, targets), {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let settled = false
    const timeout = setTimeout(() => {
      child.kill()
      finish(true)
    }, AI_VAULT_SESSION_RG_TIMEOUT_MS)

    const finish = (truncated: boolean): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timeout)
      child.stdout?.off('data', onData)
      child.off('error', onClose)
      child.off('close', onClose)
      const paths = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
      resolve({ paths, truncated })
    }

    const onData = (chunk: string): void => {
      stdout += chunk
    }
    const onClose = (): void => finish(false)

    child.stdout?.setEncoding('utf-8')
    child.stdout?.on('data', onData)
    child.stderr?.resume()
    child.once('error', onClose)
    child.once('close', onClose)
  })
}

function uniquePaths(paths: readonly string[]): string[] {
  return [...new Set(paths)]
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '')
}

function pathsReferToSameFile(left: string, right: string): boolean {
  return normalizePath(left) === normalizePath(right) || left === right
}

function parentDirectory(filePath: string): string {
  const slash = filePath.includes('\\') && !filePath.includes('/') ? '\\' : '/'
  const separator = filePath.lastIndexOf(slash)
  return separator >= 0 ? filePath.slice(0, separator) : '.'
}
