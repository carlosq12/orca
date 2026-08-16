export function getGitLabIssueTotalPages(
  results: readonly { items: readonly unknown[]; totalPages?: number }[]
): number {
  return results.reduce((maximum, result) => {
    if (typeof result.totalPages !== 'number' || !Number.isFinite(result.totalPages)) {
      return maximum
    }
    return Math.max(maximum, Math.floor(result.totalPages))
  }, 1)
}

export function shouldRetreatFromEmptyGitLabIssuePage(args: {
  currentPage: number
  itemCount: number
  errorCount: number
}): boolean {
  return args.currentPage > 0 && args.itemCount === 0 && args.errorCount === 0
}

const GITLAB_TASK_LIST_TIMEOUT_MS = 35_000

export function withGitLabTaskListTimeout<T>(
  request: Promise<T>,
  timeoutMs = GITLAB_TASK_LIST_TIMEOUT_MS
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null
  const timeout = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error('GitLab list request timed out.')),
      Math.max(1, timeoutMs)
    )
  })
  return Promise.race([request, timeout]).finally(() => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId)
    }
  })
}
