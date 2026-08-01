import type { ProjectGroup } from '../../../../shared/types'
import {
  LOCAL_EXECUTION_HOST_ID,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host'

type ProjectGroupHostParts = Pick<ProjectGroup, 'connectionId' | 'executionHostId'>

export function getProjectGroupHostId(group: ProjectGroupHostParts): ExecutionHostId {
  if (group.executionHostId) {
    return group.executionHostId as ExecutionHostId
  }
  return group.connectionId ? toSshExecutionHostId(group.connectionId) : LOCAL_EXECUTION_HOST_ID
}

export function getProjectGroupHostIdentity(group: ProjectGroup): string {
  return JSON.stringify([getProjectGroupHostId(group), group.id])
}
