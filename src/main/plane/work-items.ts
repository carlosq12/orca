import { PLANE_WORK_ITEM_KEY_PATTERN } from '../../shared/plane-work-item-url'
import type {
  PlaneComment,
  PlaneProject,
  PlaneWorkItem,
  PlaneWorkItemSearchResult
} from '../../shared/plane-types'
import {
  PlaneApiError,
  buildQuery,
  planeRequest,
  workspacePath,
  type PlaneClientForWorkspace
} from './authenticated-request'
import { PLANE_PAGE_SIZE, listAllPages } from './cursor-pagination'
import { planeHtmlToText } from './description-markdown'
import { findProjectByIdentifier, listStates } from './project-metadata'
import { mapPlaneMember, mapPlaneWorkItem } from './work-item-mapping'

// Plane returns bare ids for these unless expansion is requested.
const WORK_ITEM_EXPAND = 'state,assignees,labels'
const WORK_ITEM_LIST_MAX = 250
const SEARCH_LIMIT = 20

export type PlaneWorkItemList = {
  items: PlaneWorkItem[]
  /** True when the read stopped at a bound; callers should say so in the UI. */
  truncated: boolean
}

export function parsePlaneWorkItemKey(
  key: string
): { projectIdentifier: string; sequenceId: number } | null {
  const trimmed = key.trim()
  if (!PLANE_WORK_ITEM_KEY_PATTERN.test(trimmed)) {
    return null
  }
  const separator = trimmed.lastIndexOf('-')
  const sequenceId = Number.parseInt(trimmed.slice(separator + 1), 10)
  if (!Number.isSafeInteger(sequenceId) || sequenceId <= 0) {
    return null
  }
  return { projectIdentifier: trimmed.slice(0, separator).toUpperCase(), sequenceId }
}

/**
 * Resolves the human identifier shown in Plane (`PROJ-123`) through the
 * workspace-level endpoint, so no project id is needed up front.
 */
export async function getWorkItemByKey(
  client: PlaneClientForWorkspace,
  key: string,
  knownProject?: PlaneProject
): Promise<PlaneWorkItem | null> {
  const parsed = parsePlaneWorkItemKey(key)
  if (!parsed) {
    return null
  }
  const raw = await planeRequest<unknown>(
    client,
    `${workspacePath(client.workspace, `work-items/${encodeURIComponent(parsed.projectIdentifier)}-${parsed.sequenceId}/`)}${buildQuery(
      { expand: WORK_ITEM_EXPAND }
    )}`
  ).catch((error: unknown) => {
    if (error instanceof PlaneApiError && error.status === 404) {
      return null
    }
    throw error
  })
  if (!raw) {
    return null
  }
  const project = knownProject ?? (await findProjectByIdentifier(client, parsed.projectIdentifier))
  if (!project) {
    return null
  }
  return mapPlaneWorkItem(raw, { workspace: client.workspace, project })
}

export async function getWorkItem(
  client: PlaneClientForWorkspace,
  project: PlaneProject,
  workItemId: string
): Promise<PlaneWorkItem | null> {
  const raw = await planeRequest<unknown>(
    client,
    `${workspacePath(client.workspace, `projects/${encodeURIComponent(project.id)}/work-items/${encodeURIComponent(workItemId)}/`)}${buildQuery(
      { expand: WORK_ITEM_EXPAND }
    )}`
  )
  return mapPlaneWorkItem(raw, { workspace: client.workspace, project })
}

export async function listWorkItems(
  client: PlaneClientForWorkspace,
  project: PlaneProject,
  options: { orderBy?: string; maxItems?: number } = {}
): Promise<PlaneWorkItemList> {
  const { items, truncated } = await listAllPages<unknown>(
    (cursor) =>
      planeRequest(
        client,
        `${workspacePath(client.workspace, `projects/${encodeURIComponent(project.id)}/work-items/`)}${buildQuery(
          {
            per_page: PLANE_PAGE_SIZE,
            expand: WORK_ITEM_EXPAND,
            order_by: options.orderBy ?? '-updated_at',
            ...(cursor ? { cursor } : {})
          }
        )}`
      ),
    { maxItems: options.maxItems ?? WORK_ITEM_LIST_MAX }
  )
  const context = { workspace: client.workspace, project }
  const mapped = items.map((raw) => mapPlaneWorkItem(raw, context))
  if (!mapped.includes(null)) {
    return { items: mapped as PlaneWorkItem[], truncated }
  }
  // A row only fails to map when its state could not be resolved, which happens
  // on deployments that ignore `expand`. Re-map against the project's states
  // rather than returning a silently short list.
  const stateById = new Map((await listStates(client, project.id)).map((s) => [s.id, s]))
  return {
    items: items
      .map((raw) => mapPlaneWorkItem(raw, { ...context, stateById }))
      .filter((item): item is PlaneWorkItem => item !== null),
    truncated
  }
}

/** Workspace-wide fuzzy search over work item name, sequence id and project key. */
export async function searchWorkItems(
  client: PlaneClientForWorkspace,
  search: string,
  options: { limit?: number; projectId?: string | null; signal?: AbortSignal } = {}
): Promise<PlaneWorkItemSearchResult[]> {
  const query = search.trim()
  if (!query) {
    return []
  }
  const payload = await planeRequest<{ issues?: unknown }>(
    client,
    `${workspacePath(client.workspace, 'work-items/search/')}${buildQuery({
      search: query,
      limit: options.limit ?? SEARCH_LIMIT,
      // The endpoint only honours project_id when workspace_search is false.
      workspace_search: options.projectId ? 'false' : 'true',
      ...(options.projectId ? { project_id: options.projectId } : {})
    })}`,
    options.signal ? { signal: options.signal } : undefined
  )
  const rows = Array.isArray(payload?.issues) ? payload.issues : []
  return rows
    .map((row) => mapSearchResult(row))
    .filter((row): row is PlaneWorkItemSearchResult => row !== null)
}

export async function listComments(
  client: PlaneClientForWorkspace,
  project: PlaneProject,
  workItemId: string
): Promise<PlaneComment[]> {
  const { items } = await listAllPages<unknown>((cursor) =>
    planeRequest(
      client,
      `${workspacePath(client.workspace, `projects/${encodeURIComponent(project.id)}/work-items/${encodeURIComponent(workItemId)}/comments/`)}${buildQuery(
        // Without expansion the actor is a bare uuid and every comment reads
        // as authorless.
        { per_page: PLANE_PAGE_SIZE, expand: 'actor', ...(cursor ? { cursor } : {}) }
      )}`
    )
  )
  return items
    .map((raw) => mapComment(raw))
    .filter((comment): comment is PlaneComment => comment !== null)
}

function mapComment(raw: unknown): PlaneComment | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const record = raw as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id : null
  if (!id) {
    return null
  }
  const user = mapPlaneMember(record.actor ?? record.created_by ?? null)
  return {
    id,
    body: planeHtmlToText(typeof record.comment_html === 'string' ? record.comment_html : ''),
    createdAt: typeof record.created_at === 'string' ? record.created_at : '',
    ...(typeof record.updated_at === 'string' ? { updatedAt: record.updated_at } : {}),
    ...(user ? { user } : {})
  }
}

function mapSearchResult(raw: unknown): PlaneWorkItemSearchResult | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const record = raw as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id : null
  const sequenceId = Number(record.sequence_id)
  const projectIdentifier =
    typeof record.project__identifier === 'string' ? record.project__identifier.toUpperCase() : null
  const projectId = typeof record.project_id === 'string' ? record.project_id : null
  if (!id || !projectIdentifier || !projectId || !Number.isInteger(sequenceId)) {
    return null
  }
  return {
    id,
    key: `${projectIdentifier}-${sequenceId}`,
    sequenceId,
    title: typeof record.name === 'string' ? record.name : '(untitled)',
    projectId,
    projectIdentifier
  }
}
