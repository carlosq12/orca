import { gitLabHostFromUrl, normalizeGitLabUrl } from './project-ref-parser'

export type LocalGitExecOptions = {
  wslDistro?: string
}

let configuredGitLabUrl = normalizeGitLabUrl(undefined)

export function setConfiguredGitLabUrl(value: unknown): void {
  configuredGitLabUrl = normalizeGitLabUrl(value)
}

/** @internal - retained for test compatibility; host discovery no longer caches. */
export function _resetKnownHostsCache(): void {
  configuredGitLabUrl = normalizeGitLabUrl(undefined)
}

/** @deprecated GitLab routing now uses the configured global instance. */
export async function getGlabKnownHosts(
  _connectionId?: string | null,
  _localGitOptions: LocalGitExecOptions = {}
): Promise<readonly string[]> {
  const host = gitLabHostFromUrl(configuredGitLabUrl)
  return host ? [host] : []
}

export function parseGlabAuthStatusHosts(output: string): string[] {
  const hosts = new Set<string>()
  // Why: self-hosted GitLab can run on a non-default port; preserve it so
  // services on the same hostname remain distinct downstream.
  for (const match of output.matchAll(/logged in to ([a-zA-Z0-9.-]+(?::\d+)?)/gi)) {
    hosts.add(match[1].toLowerCase())
  }
  for (const line of output.split('\n')) {
    const bareLine = line.trim()
    const hostLine = bareLine.endsWith(':') ? bareLine.slice(0, -1) : bareLine
    if (
      line === bareLine &&
      /^[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?(?::\d+)?$/.test(hostLine)
    ) {
      hosts.add(hostLine.toLowerCase())
    }
  }
  return Array.from(hosts)
}
