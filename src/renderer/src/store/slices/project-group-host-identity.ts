import type { ProjectGroup } from '../../../../shared/types'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host'

type ProjectGroupHostParts = Pick<ProjectGroup, 'connectionId' | 'executionHostId'>

export function getProjectGroupHostId(group: ProjectGroupHostParts): ExecutionHostId {
  // Why: the stamp is persisted as a plain string; parse rather than trust it, so a malformed
  // value falls back to the connection instead of becoming a host id nothing can match.
  const parsed = parseExecutionHostId(group.executionHostId)
  if (parsed) {
    return parsed.id
  }
  return group.connectionId ? toSshExecutionHostId(group.connectionId) : LOCAL_EXECUTION_HOST_ID
}

export function getProjectGroupHostIdentity(group: ProjectGroup): string {
  return JSON.stringify([getProjectGroupHostId(group), group.id])
}
