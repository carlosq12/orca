export const AI_VAULT_SESSION_RG_MAX_FILESIZE = '8M'
export const AI_VAULT_SESSION_RG_TIMEOUT_MS = 12_000
export const AI_VAULT_SESSION_RG_MAX_TARGETS = 500

/**
 * Build the complete rg argv for Session History transcript search.
 * Callers spawn `rg` with this array as-is via the existing wsl-aware helper.
 */
export function buildAiVaultSessionRgArgs(query: string, targets: readonly string[]): string[] {
  return [
    '--files-with-matches',
    '--hidden',
    '--no-ignore',
    '--ignore-case',
    '--fixed-strings',
    '--max-filesize',
    AI_VAULT_SESSION_RG_MAX_FILESIZE,
    '--',
    query,
    ...targets
  ]
}

export function siblingTranscriptPath(filePath: string, fileName: string): string {
  const slash = filePath.includes('\\') && !filePath.includes('/') ? '\\' : '/'
  const separator = filePath.lastIndexOf(slash)
  const directory = separator >= 0 ? filePath.slice(0, separator) : filePath
  return `${directory}${slash}${fileName}`
}

export function isSqliteSessionPath(filePath: string): boolean {
  const lower = filePath.toLowerCase()
  return lower.endsWith('.db') || lower.endsWith('.sqlite') || lower.endsWith('.sqlite3')
}

export function aiVaultSessionRgTargets(session: { agent: string; filePath: string }): string[] {
  if (!session.filePath || isSqliteSessionPath(session.filePath)) {
    return []
  }
  const targets = [session.filePath]
  if (session.agent === 'grok') {
    targets.push(siblingTranscriptPath(session.filePath, 'chat_history.jsonl'))
  }
  return targets
}
