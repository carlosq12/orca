import {
  createExplicitBareRepositoryReadState,
  type ExplicitBareRepositoryReadState
} from '../../shared/git-bare-repository-command'

export type GitRuntimeOptions = {
  wslDistro?: string
  signal?: AbortSignal
}

export type GitExplicitBareRepositoryReadOptions = GitRuntimeOptions & {
  explicitBareRepositoryReadState: ExplicitBareRepositoryReadState
}

export function createGitExplicitBareRepositoryReadOptions(
  options: GitRuntimeOptions
): GitExplicitBareRepositoryReadOptions {
  return { ...options, explicitBareRepositoryReadState: createExplicitBareRepositoryReadState() }
}

export function gitOptionsForWorktree(
  cwd: string,
  options: GitRuntimeOptions = {}
): { cwd: string; wslDistro?: string; signal?: AbortSignal } {
  return {
    cwd,
    ...(options.wslDistro ? { wslDistro: options.wslDistro } : {}),
    ...(options.signal ? { signal: options.signal } : {})
  }
}

export function gitExplicitBareRepositoryReadOptionsForWorktree(
  cwd: string,
  options: GitExplicitBareRepositoryReadOptions
): ReturnType<typeof gitOptionsForWorktree> & {
  allowExplicitBareRepositoryRetry: true
  explicitBareRepositoryReadState: ExplicitBareRepositoryReadState
} {
  return {
    ...gitOptionsForWorktree(cwd, options),
    allowExplicitBareRepositoryRetry: true,
    explicitBareRepositoryReadState: options.explicitBareRepositoryReadState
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
