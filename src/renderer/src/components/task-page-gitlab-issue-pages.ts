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
