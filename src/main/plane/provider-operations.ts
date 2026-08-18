import type {
  PlaneComment,
  PlaneCreateWorkItemResult,
  PlaneLabel,
  PlaneMember,
  PlaneMutationResult,
  PlanePriority,
  PlaneProject,
  PlaneState,
  PlaneWorkItem,
  PlaneWorkItemSearchResult,
  PlaneWorkItemUpdate,
  PlaneWorkspaceSelection
} from '../../shared/plane-types'
import type { PlaneClientForWorkspace } from './authenticated-request'
import { getClients } from './client'
import { listLabels, listProjects, listStates, listWorkspaceMembers } from './project-metadata'
import { addComment, createWorkItem, updateWorkItem } from './work-item-write'
import {
  getWorkItemByKey,
  listComments,
  listWorkItems,
  searchWorkItems,
  type PlaneWorkItemList
} from './work-items'

/**
 * Argument-shaped operations shared by the IPC handlers and the runtime RPC
 * methods, so client resolution lives in one place instead of being repeated at
 * both transports. Validation stays at the edges.
 */

export type PlaneProjectScope = {
  project: PlaneProject
  workspaceId?: string
}

// Takes the first client for the selection. Under an 'all' selection that means
// the active workspace, matching how the Jira provider resolves a site; reads
// that should span workspaces will need to fan out explicitly.
function requireClient(workspaceId?: string): PlaneClientForWorkspace {
  const client = getClients(workspaceId as PlaneWorkspaceSelection | undefined)[0]
  if (!client) {
    throw new Error('Not connected to Plane.')
  }
  return client
}

export function planeListProjects(workspaceId?: string): Promise<PlaneProject[]> {
  return listProjects(requireClient(workspaceId))
}

export function planeListStates(projectId: string, workspaceId?: string): Promise<PlaneState[]> {
  return listStates(requireClient(workspaceId), projectId)
}

export function planeListLabels(projectId: string, workspaceId?: string): Promise<PlaneLabel[]> {
  return listLabels(requireClient(workspaceId), projectId)
}

export function planeListMembers(workspaceId?: string): Promise<PlaneMember[]> {
  return listWorkspaceMembers(requireClient(workspaceId))
}

export function planeListWorkItems(
  args: PlaneProjectScope & { orderBy?: string; limit?: number }
): Promise<PlaneWorkItemList> {
  return listWorkItems(requireClient(args.workspaceId), args.project, {
    ...(args.orderBy ? { orderBy: args.orderBy } : {}),
    ...(args.limit === undefined ? {} : { maxItems: args.limit })
  })
}

export function planeGetWorkItem(args: {
  key: string
  workspaceId?: string
  project?: PlaneProject
}): Promise<PlaneWorkItem | null> {
  return getWorkItemByKey(requireClient(args.workspaceId), args.key, args.project)
}

export function planeSearchWorkItems(args: {
  search: string
  limit?: number
  projectId?: string | null
  workspaceId?: string
  signal?: AbortSignal
}): Promise<PlaneWorkItemSearchResult[]> {
  return searchWorkItems(requireClient(args.workspaceId), args.search, {
    ...(args.limit === undefined ? {} : { limit: args.limit }),
    projectId: args.projectId ?? null,
    ...(args.signal ? { signal: args.signal } : {})
  })
}

export function planeWorkItemComments(
  args: PlaneProjectScope & { workItemId: string }
): Promise<PlaneComment[]> {
  return listComments(requireClient(args.workspaceId), args.project, args.workItemId)
}

export function planeUpdateWorkItem(
  args: PlaneProjectScope & { workItemId: string; updates: PlaneWorkItemUpdate }
): Promise<PlaneMutationResult> {
  return updateWorkItem(
    requireClient(args.workspaceId),
    args.project,
    args.workItemId,
    args.updates
  )
}

export function planeAddComment(
  args: PlaneProjectScope & { workItemId: string; body: string }
): Promise<PlaneMutationResult> {
  return addComment(requireClient(args.workspaceId), args.project, args.workItemId, args.body)
}

export function planeCreateWorkItem(
  args: PlaneProjectScope & {
    title: string
    description?: string
    stateId?: string
    priority?: PlanePriority
    assigneeIds?: string[]
    labelIds?: string[]
  }
): Promise<PlaneCreateWorkItemResult> {
  return createWorkItem(requireClient(args.workspaceId), args.project, {
    projectId: args.project.id,
    title: args.title,
    ...(args.description === undefined ? {} : { description: args.description }),
    ...(args.stateId === undefined ? {} : { stateId: args.stateId }),
    ...(args.priority === undefined ? {} : { priority: args.priority }),
    ...(args.assigneeIds === undefined ? {} : { assigneeIds: args.assigneeIds }),
    ...(args.labelIds === undefined ? {} : { labelIds: args.labelIds })
  })
}
