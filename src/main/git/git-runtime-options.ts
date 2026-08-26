import {
  createExplicitBareRepositoryReadState,
  type ExplicitBareRepositoryReadState
} from '../../shared/git-bare-repository-command'

export type GitRuntimeOptions = {
  wslDistro?: string
  signal?: AbortSignal
}

const compareReadStateKey = Symbol('compareReadState')

export type GitCompareOptions = GitRuntimeOptions & {
  [compareReadStateKey]: ExplicitBareRepositoryReadState
}

export function createGitCompareOptions(options: GitRuntimeOptions): GitCompareOptions {
  return { ...options, [compareReadStateKey]: createExplicitBareRepositoryReadState() }
}

export function gitOptionsForWorktree(
  cwd: string,
  options: GitRuntimeOptions = {}
): {
  cwd: string
  wslDistro?: string
  signal?: AbortSignal
  allowExplicitBareRepositoryRetry?: true
  explicitBareRepositoryReadState?: ExplicitBareRepositoryReadState
} {
  const readState =
    compareReadStateKey in options ? (options as GitCompareOptions)[compareReadStateKey] : undefined
  return {
    cwd,
    ...(options.wslDistro ? { wslDistro: options.wslDistro } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
    ...(readState
      ? {
          allowExplicitBareRepositoryRetry: true as const,
          explicitBareRepositoryReadState: readState
        }
      : {})
  }
}

export function gitStatusReadOptionsForWorktree(
  cwd: string,
  options: GitRuntimeOptions = {}
): {
  cwd: string
  wslDistro?: string
  signal?: AbortSignal
  preferWslDirectGit: true
} {
  return { ...gitOptionsForWorktree(cwd, options), preferWslDirectGit: true }
}
