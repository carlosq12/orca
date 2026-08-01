import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectGroup, Repo } from '../../../../shared/types'
import {
  assignAddedProjectToTargetGroup,
  type AddedProjectGroupAssignmentState
} from './added-project-group-assignment'

const mocks = vi.hoisted(() => ({ toastError: vi.fn() }))

vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))

function makeRepo(overrides: Partial<Repo> & { id: string }): Repo {
  return {
    path: `/tmp/${overrides.id}`,
    displayName: overrides.id,
    projectGroupId: null,
    ...overrides
  } as Repo
}

function makeGroup(id: string, name: string): ProjectGroup {
  return { id, name } as ProjectGroup
}

function makeState(
  overrides: Partial<AddedProjectGroupAssignmentState> = {}
): AddedProjectGroupAssignmentState {
  return {
    addProjectTargetGroupId: null,
    projectGroups: [],
    moveProjectToGroup: vi.fn().mockResolvedValue(true),
    ...overrides
  }
}

beforeEach(() => {
  mocks.toastError.mockReset()
})

describe('assignAddedProjectToTargetGroup', () => {
  it('does nothing when the flow has no target group', async () => {
    const state = makeState()

    await assignAddedProjectToTargetGroup(state, makeRepo({ id: 'repo-1' }))

    expect(state.moveProjectToGroup).not.toHaveBeenCalled()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('moves the added project into the target group', async () => {
    const state = makeState({
      addProjectTargetGroupId: 'group-1',
      projectGroups: [makeGroup('group-1', 'OSS')]
    })

    await assignAddedProjectToTargetGroup(state, makeRepo({ id: 'repo-1' }))

    expect(state.moveProjectToGroup).toHaveBeenCalledWith('repo-1', 'group-1')
  })

  // Why: a nested folder import creates its own group; overriding it would undo that import mode.
  it('leaves a project that the add flow already grouped alone', async () => {
    const state = makeState({
      addProjectTargetGroupId: 'group-1',
      projectGroups: [makeGroup('group-1', 'OSS')]
    })

    await assignAddedProjectToTargetGroup(
      state,
      makeRepo({ id: 'repo-1', projectGroupId: 'group-imported' })
    )

    expect(state.moveProjectToGroup).not.toHaveBeenCalled()
  })

  it('skips a target group that no longer exists', async () => {
    const state = makeState({ addProjectTargetGroupId: 'group-gone', projectGroups: [] })

    await assignAddedProjectToTargetGroup(state, makeRepo({ id: 'repo-1' }))

    expect(state.moveProjectToGroup).not.toHaveBeenCalled()
  })

  it('reports a failed move instead of leaving the project silently ungrouped', async () => {
    const state = makeState({
      addProjectTargetGroupId: 'group-1',
      projectGroups: [makeGroup('group-1', 'OSS')],
      moveProjectToGroup: vi.fn().mockResolvedValue(false)
    })

    await assignAddedProjectToTargetGroup(state, makeRepo({ id: 'repo-1', displayName: 'orca' }))

    expect(mocks.toastError).toHaveBeenCalledTimes(1)
    const [message, options] = mocks.toastError.mock.calls[0]
    expect(String(message)).toContain('OSS')
    expect(String(options?.description)).toContain('orca')
  })

  it('reports a rejected move', async () => {
    const state = makeState({
      addProjectTargetGroupId: 'group-1',
      projectGroups: [makeGroup('group-1', 'OSS')],
      moveProjectToGroup: vi.fn().mockRejectedValue(new Error('host offline'))
    })

    await assignAddedProjectToTargetGroup(state, makeRepo({ id: 'repo-1' }))

    expect(mocks.toastError).toHaveBeenCalledTimes(1)
  })
})
