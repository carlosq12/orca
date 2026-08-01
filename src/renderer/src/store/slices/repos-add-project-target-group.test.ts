import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestStore } from './store-test-helpers'
import { upsertAddedRepoWithProjectHostSetup } from '../../components/sidebar/add-repo-store-upsert'
import type { ProjectGroup, Repo } from '../../../../shared/types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import type { AddProjectTarget } from '../../lib/added-project-group-assignment'

const LOCAL_TARGET: AddProjectTarget = { groupId: 'group-1', hostId: LOCAL_EXECUTION_HOST_ID }

const projectGroup: ProjectGroup = {
  id: 'group-1',
  name: 'OSS',
  parentPath: null,
  connectionId: null,
  executionHostId: null,
  parentGroupId: null,
  createdFrom: 'manual',
  tabOrder: 0,
  isCollapsed: false,
  color: null,
  createdAt: 1,
  updatedAt: 1
}

const addedRepo: Repo = {
  id: 'repo-1',
  path: '/tmp/orca',
  displayName: 'orca',
  badgeColor: '#111',
  addedAt: 2
}

const reposAdd = vi.fn()
const reposList = vi.fn()
const projectGroupsMoveProject = vi.fn()
const projectGroupsList = vi.fn()

beforeEach(() => {
  reposAdd.mockReset()
  reposAdd.mockResolvedValue({ repo: addedRepo })
  reposList.mockReset()
  reposList.mockResolvedValue([])
  projectGroupsList.mockReset()
  projectGroupsList.mockResolvedValue([projectGroup])
  projectGroupsMoveProject.mockReset()
  projectGroupsMoveProject.mockImplementation(({ groupId }: { groupId: string | null }) => ({
    ...addedRepo,
    projectGroupId: groupId
  }))
  vi.stubGlobal('window', {
    api: {
      repos: { add: reposAdd, list: reposList },
      projectGroups: { list: projectGroupsList, moveProject: projectGroupsMoveProject }
    }
  })
})

// Why: the assignment runs fire-and-forget, so "it never fired" needs the microtask queue
// drained before asserting rather than a bare await on the add.
async function flushAssignment(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

// Why: the add-project entry points split across two funnels — the repo slice's addRepoPath
// and the dialog-side upsert helper. A target group has to survive both.
describe('add project into a target group', () => {
  it('assigns a project added through addRepoPath', async () => {
    const store = createTestStore()
    store.setState({ projectGroups: [projectGroup], addProjectTarget: LOCAL_TARGET })

    await store.getState().addRepoPath('/tmp/orca')
    // Why: the assignment is fire-and-forget so a slow host cannot stall the add.
    await vi.waitFor(() => expect(projectGroupsMoveProject).toHaveBeenCalled())

    expect(projectGroupsMoveProject).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'repo-1', groupId: 'group-1' })
    )
  })

  // Why: the project is already persisted when addRepoPath returns; waiting on the group move
  // would expose moveProjectToGroup's 15s remote timeout to every caller.
  it('returns from addRepoPath without waiting for the group move', async () => {
    const store = createTestStore()
    let releaseMove = (): void => {}
    projectGroupsMoveProject.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseMove = () => resolve({ ...addedRepo, projectGroupId: 'group-1' })
        })
    )
    store.setState({ projectGroups: [projectGroup], addProjectTarget: LOCAL_TARGET })

    await expect(store.getState().addRepoPath('/tmp/orca')).resolves.toBeTruthy()

    releaseMove()
  })

  it('assigns a project added through the dialog upsert helper', async () => {
    // Why: the helper reads the app store singleton rather than an injected store.
    const { useAppStore } = await import('../index')
    useAppStore.setState({
      repos: [],
      projectGroups: [projectGroup],
      addProjectTarget: LOCAL_TARGET
    })

    upsertAddedRepoWithProjectHostSetup(addedRepo)
    await vi.waitFor(() => expect(projectGroupsMoveProject).toHaveBeenCalled())

    expect(projectGroupsMoveProject).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'repo-1', groupId: 'group-1' })
    )
  })

  it('leaves an add with no target ungrouped', async () => {
    const store = createTestStore()
    store.setState({ projectGroups: [projectGroup], addProjectTarget: null })

    await store.getState().addRepoPath('/tmp/orca')
    await flushAssignment()

    expect(projectGroupsMoveProject).not.toHaveBeenCalled()
  })

  // Why: picking a folder that is already a project is still an explicit request to put it in
  // this group, so it gets grouped rather than being a no-op the user cannot explain.
  it('groups a re-added project that had no group', async () => {
    const store = createTestStore()
    store.setState({
      repos: [addedRepo],
      projectGroups: [projectGroup],
      addProjectTarget: LOCAL_TARGET
    })

    await store.getState().addRepoPath('/tmp/orca')
    await vi.waitFor(() => expect(projectGroupsMoveProject).toHaveBeenCalled())

    expect(projectGroupsMoveProject).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'repo-1', groupId: 'group-1' })
    )
  })

  // Why: the counterpart — an existing group is the user's earlier decision and outranks this one.
  it('leaves a re-added project in the group it already had', async () => {
    const store = createTestStore()
    const groupedRepo = { ...addedRepo, projectGroupId: 'group-other' }
    reposAdd.mockResolvedValue({ repo: groupedRepo })
    store.setState({
      repos: [groupedRepo],
      projectGroups: [projectGroup],
      addProjectTarget: LOCAL_TARGET
    })

    await store.getState().addRepoPath('/tmp/orca')
    await flushAssignment()

    expect(projectGroupsMoveProject).not.toHaveBeenCalled()
    expect(store.getState().repos.find((repo) => repo.id === 'repo-1')?.projectGroupId).toBe(
      'group-other'
    )
  })

  // Why: one Add Project flow places one project; a later unrelated add must not inherit it.
  it('does not reuse the target for a second add', async () => {
    const store = createTestStore()
    store.setState({ projectGroups: [projectGroup], addProjectTarget: LOCAL_TARGET })

    await store.getState().addRepoPath('/tmp/orca')
    await vi.waitFor(() => expect(projectGroupsMoveProject).toHaveBeenCalled())
    projectGroupsMoveProject.mockClear()
    reposAdd.mockResolvedValue({ repo: { ...addedRepo, id: 'repo-2', path: '/tmp/other' } })
    await store.getState().addRepoPath('/tmp/other')
    await flushAssignment()

    expect(projectGroupsMoveProject).not.toHaveBeenCalled()
  })
})
