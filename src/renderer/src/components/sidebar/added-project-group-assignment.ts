import { toast } from 'sonner'
import type { ProjectGroup, Repo } from '../../../../shared/types'
import { translate } from '@/i18n/i18n'

export type AddedProjectGroupAssignmentState = {
  addProjectTargetGroupId: string | null
  projectGroups: readonly ProjectGroup[]
  moveProjectToGroup: (projectId: string, groupId: string | null) => Promise<boolean>
}

/**
 * Puts a freshly added project into the group its Add Project flow was started from.
 * No-op for the sidebar's ungrouped entry points, which carry no target group.
 */
export async function assignAddedProjectToTargetGroup(
  state: AddedProjectGroupAssignmentState,
  repo: Repo
): Promise<void> {
  const groupId = state.addProjectTargetGroupId
  // Why: a nested import can create its own group — that assignment wins.
  if (!groupId || repo.projectGroupId) {
    return
  }
  const group = state.projectGroups.find((candidate) => candidate.id === groupId)
  if (!group) {
    return
  }

  let moved = false
  try {
    moved = await state.moveProjectToGroup(repo.id, groupId)
  } catch (err) {
    console.error('Failed to add project to target group:', err)
  }
  if (moved) {
    return
  }

  toast.error(
    translate(
      'auto.components.sidebar.added-project-group-assignment.moveFailed',
      'Could not add the project to {{group}}',
      { group: group.name }
    ),
    {
      description: translate(
        'auto.components.sidebar.added-project-group-assignment.moveFailedDesc',
        '{{project}} was added but stays outside the group.',
        { project: repo.displayName }
      )
    }
  )
}
