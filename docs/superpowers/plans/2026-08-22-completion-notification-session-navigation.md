# Completion Notification Session Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a completion-notification click reliably enter the originating terminal or native chat session after its workspace has activated, with a project-only fallback when the session is gone.

**Architecture:** Keep notification delivery in the main process, but replace the current pair of renderer events with one renderer-local activation payload carrying an optional pane key and required notification `executionHostId`. The renderer awaits canonical host-qualified git-worktree or folder-workspace activation, validates the pane against current workspace and PTY ownership, then reuses `activateTabAndFocusPane`; shared runtime stream types stay unchanged.

**Tech Stack:** Electron IPC, TypeScript, Zustand, Vitest

---

Related issue: [#15943](https://github.com/stablyai/orca/issues/15943)

Related design: `docs/superpowers/specs/2026-08-22-completion-notification-session-navigation-design.md`

## File Structure

- Modify `src/main/ipc/native-notification-delivery.ts`: emit one notification-click activation intent for git worktrees and folder workspaces.
- Modify `src/main/ipc/notifications-retention-lifecycle.test.ts`: pin the main-process click payload and folder-workspace coverage.
- Modify `src/preload/api/ui-command-event-api.ts`: define the renderer-local activation payload contract.
- Modify `src/preload/index.ts`: forward that typed payload without changing channels.
- Modify `src/shared/notification-settings-types.ts`: capture the execution host with the notification target.
- Add `src/renderer/src/components/terminal-pane/notification-navigation-target.ts`: derive a provable pane/workspace host and degrade foreign PTYs to project-only navigation.
- Add `src/renderer/src/components/terminal-pane/notification-navigation-target.test.ts`: pin exact-host routing and foreign-PTY fallback.
- Modify `src/renderer/src/components/terminal-pane/use-notification-dispatch.ts`: dispatch the safe navigation target with the notification.
- Modify `src/renderer/src/components/terminal-pane/use-notification-dispatch.test.ts`: pin notification target forwarding.
- Modify `src/renderer/src/components/terminal-pane/terminal-notification-state.ts`: verify a pane's PTY owner against the notification host.
- Add `src/renderer/src/components/terminal-pane/terminal-notification-state-host.test.ts`: pin mismatched-host rejection.
- Add `src/renderer/src/hooks/notification-runtime-navigation.ts`: confirm an existing runtime tab/leaf or fall back to its worktree without terminal seeding; keep folder fallback on the renderer path.
- Add `src/renderer/src/hooks/notification-runtime-navigation.test.ts`: pin exact-leaf, rejected-tab, project-only, and folder runtime behavior.
- Modify `src/renderer/src/runtime/web-runtime-session.ts`: forward the existing optional runtime activation leaf field.
- Modify `src/renderer/src/runtime/web-runtime-session-tab-activate-close.test.ts`: pin leaf forwarding on the existing wire contract.
- Modify `src/renderer/src/hooks/useIpcEvents.ts`: await workspace activation, validate the pane, and focus the originating session.
- Modify `src/renderer/src/hooks/useIpcEvents-cli-worktree-activation.test.ts`: pin ordering, exact-session focus, stale fallback, and folder-workspace routing.

### Task 1: Send one notification navigation intent

**Files:**

- Modify: `src/main/ipc/notifications-retention-lifecycle.test.ts`
- Modify: `src/main/ipc/native-notification-delivery.ts`
- Modify: `src/preload/api/ui-command-event-api.ts`
- Modify: `src/preload/index.ts`

- [ ] **Step 1: Change the main-process test to require one activation event**

Replace the existing click assertions with:

```ts
expect(webContentsSend).toHaveBeenCalledWith('ui:activateWorktree', {
  repoId: 'repo',
  worktreeId: 'repo::wt1',
  notificationPaneKey: paneKey,
  executionHostId: 'ssh:build-box'
})
expect(webContentsSend).not.toHaveBeenCalledWith('ui:focusTerminal', expect.anything())
```

Add a second test that dispatches a folder workspace and expects a click handler plus a repo-free payload:

```ts
it('routes folder workspace notification clicks without a repo id', async () => {
  const webContentsSend = vi.fn()
  getTrustedUIRendererWindowMock.mockReturnValue({
    isDestroyed: () => false,
    isMinimized: () => false,
    show: vi.fn(),
    focus: vi.fn(),
    webContents: { send: webContentsSend }
  } as never)
  registerNotificationHandlers({
    getSettings: () => ({
      notifications: {
        enabled: true,
        agentTaskComplete: true,
        terminalBell: true,
        suppressWhenFocused: false
      }
    })
  } as never)

  const paneKey = 'tab-folder:11111111-1111-4111-8111-111111111111'
  await getDispatchHandler()(
    {},
    {
      source: 'agent-task-complete',
      worktreeId: 'folder:folder-1',
      paneKey,
      executionHostId: 'runtime:folder-host'
    }
  )
  getNotificationEventHandler('click')()

  expect(webContentsSend).toHaveBeenCalledWith('ui:activateWorktree', {
    worktreeId: 'folder:folder-1',
    notificationPaneKey: paneKey,
    executionHostId: 'runtime:folder-host'
  })
})
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
pnpm exec vitest run src/main/ipc/notifications-retention-lifecycle.test.ts
```

Expected: FAIL because the git-worktree click still emits `ui:focusTerminal`, and the folder-workspace notification has no click handler.

- [ ] **Step 3: Add the renderer-local activation payload type**

In `src/preload/api/ui-command-event-api.ts`, add and use:

```ts
export type UiActivateWorktreePayload = {
  repoId?: string
  worktreeId: string
  setup?: WorktreeSetupLaunch
  startup?: WorktreeStartupLaunch
  defaultTabs?: WorktreeDefaultTabsLaunch
  /** Present only for native-notification navigation; null means project-only fallback. */
  notificationPaneKey?: string | null
  /** Required for notification-marked intents; absent only for ordinary CLI events. */
  executionHostId?: ExecutionHostId
}

// Inside UiCommandEventApi:
onActivateWorktree: (callback: (data: UiActivateWorktreePayload) => void) => () => void
```

In `src/preload/index.ts`, import `UiActivateWorktreePayload` and replace both duplicated inline `onActivateWorktree` payload types:

```ts
onActivateWorktree: (callback: (data: UiActivateWorktreePayload) => void): (() => void) => {
  const listener = (_event: Electron.IpcRendererEvent, data: UiActivateWorktreePayload): void =>
    callback(data)
  ipcRenderer.on('ui:activateWorktree', listener)
  return () => ipcRenderer.removeListener('ui:activateWorktree', listener)
}
```

- [ ] **Step 4: Replace the two-event main-process click route**

In `src/main/ipc/native-notification-delivery.ts`, remove the `parsePaneKey` import and replace the worktree-format gate and click body with:

```ts
if (args.worktreeId) {
  const repoId = args.worktreeId.includes('::') ? getRepoIdFromWorktreeId(args.worktreeId) : null
  clickHandler = () => {
    release()
    const win = getTrustedUIRendererWindow()
    if (!win || win.isDestroyed()) {
      return
    }
    if (process.platform === 'darwin') {
      app.focus({ steal: true })
    }
    if (win.isMinimized()) {
      win.restore()
    }
    win.show()
    win.focus()
    win.webContents.send('ui:activateWorktree', {
      ...(repoId ? { repoId } : {}),
      worktreeId: args.worktreeId,
      notificationPaneKey: args.paneKey ?? null,
      ...(args.executionHostId ? { executionHostId: args.executionHostId } : {})
    })
  }
  notification.on('click', clickHandler)
}
```

- [ ] **Step 5: Run the focused main and preload checks**

Run:

```bash
pnpm exec vitest run src/main/ipc/notifications-retention-lifecycle.test.ts
pnpm typecheck:node
```

Expected: PASS.

- [ ] **Step 6: Commit Task 1**

```bash
git add src/main/ipc/native-notification-delivery.ts src/main/ipc/notifications-retention-lifecycle.test.ts src/preload/api/ui-command-event-api.ts src/preload/index.ts
git commit -m "feat(notifications): route clicks as one navigation intent"
```

### Task 2: Activate first, then enter the originating session

**Files:**

- Modify: `src/renderer/src/hooks/useIpcEvents-cli-worktree-activation.test.ts`
- Modify: `src/renderer/src/hooks/useIpcEvents.ts`

- [ ] **Step 1: Add renderer tests for ordered session navigation**

Rename the existing first test to `serializes activation and notification focus across workspace shapes`. Extend its harness with `repoId?: string`, `notificationPaneKey?: string | null`, `executionHostId?: ExecutionHostId`, mocked `activateTabAndFocusPane` and `activateAndRevealWorkspace` functions, plus mutable state containing a known tab/pane. Add these assertions after invoking the captured listener:

```ts
const leafId = '11111111-1111-4111-8111-111111111111'
const paneKey = `tab-session:${leafId}`
const order: string[] = []
fetchWorktrees.mockImplementation(async () => {
  order.push('fetch')
})
activateAndRevealWorktree.mockImplementation(() => {
  order.push('activate')
  return { primaryTabId: null }
})
activateTabAndFocusPane.mockImplementation(() => {
  order.push('focus')
})

activateWorktreeListenerRef.current({
  repoId: 'repo-1',
  worktreeId: 'wt-existing',
  notificationPaneKey: paneKey,
  executionHostId: 'local'
})
await vi.waitFor(() => expect(order).toEqual(['fetch', 'activate', 'focus']))
expect(activateTabAndFocusPane).toHaveBeenCalledWith('tab-session', leafId, {
  ackPaneKeyOnSuccess: paneKey,
  flashFocusedPane: true,
  scrollToBottomIfOutputSinceLastView: true
})
```

Define these mutable values before the mocked store and return them from `useAppStore.getState()`:

```ts
let tabsByWorktree: Record<
  string,
  Array<{ id: string; ptyId: string; title: string; viewMode: 'chat' }>
> = {
  'wt-existing': [{ id: 'tab-session', ptyId: 'pty-session', title: 'Codex', viewMode: 'chat' }]
}
let terminalLayoutsByTabId = {
  'tab-session': {
    root: { type: 'leaf', leafId },
    activeLeafId: leafId,
    expandedLeafId: null,
    ptyIdsByLeafId: { [leafId]: 'pty-session' }
  }
}
```

Add these properties to the existing `getState()` return object:

```ts
tabsByWorktree,
terminalLayoutsByTabId,
ptyIdsByTabId: { 'tab-session': ['pty-session'] },
suppressedPtyExitIds: {}
```

Append the closed-session fallback assertions:

```ts
tabsByWorktree = {}
activateAndRevealWorktree.mockClear()
activateTabAndFocusPane.mockClear()
activateWorktreeListenerRef.current({
  repoId: 'repo-1',
  worktreeId: 'wt-existing',
  notificationPaneKey: paneKey,
  executionHostId: 'local'
})
await vi.waitFor(() => expect(activateAndRevealWorktree).toHaveBeenCalledTimes(1))
expect(activateTabAndFocusPane).not.toHaveBeenCalled()
```

Append the folder-workspace assertions:

```ts
tabsByWorktree = {
  'folder:folder-1': [{ id: 'tab-session', ptyId: 'pty-session', title: 'Codex', viewMode: 'chat' }]
}
activateAndRevealWorkspace.mockReturnValue({ primaryTabId: null })
activateAndRevealWorkspace.mockClear()
activateTabAndFocusPane.mockClear()
fetchWorktrees.mockClear()
activateWorktreeListenerRef.current({
  worktreeId: 'folder:folder-1',
  notificationPaneKey: paneKey,
  executionHostId: 'local'
})
await vi.waitFor(() => expect(activateAndRevealWorkspace).toHaveBeenCalledTimes(1))
expect(fetchWorktrees).not.toHaveBeenCalled()
expect(activateAndRevealWorkspace).toHaveBeenCalledWith('folder:folder-1')
expect(activateTabAndFocusPane).toHaveBeenCalledWith('tab-session', leafId, {
  ackPaneKeyOnSuccess: paneKey,
  flashFocusedPane: true,
  scrollToBottomIfOutputSinceLastView: true
})
```

- [ ] **Step 2: Run the renderer test and verify RED**

Run:

```bash
pnpm exec vitest run src/renderer/src/hooks/useIpcEvents-cli-worktree-activation.test.ts
```

Expected: FAIL because `onActivateWorktree` neither accepts the notification target nor waits before focusing, and repo-free folder activation is unsupported.

- [ ] **Step 3: Make activation report success for both workspace kinds**

In `src/renderer/src/hooks/useIpcEvents.ts`, widen only the local helper input and return whether canonical activation succeeded:

```ts
type NotifiedWorktreeActivation = Omit<
  Extract<RuntimeClientEvent, { type: 'activateWorktree' }>,
  'repoId'
> & {
  repoId?: string
  notificationPaneKey?: string | null
  executionHostId?: ExecutionHostId
}

const activateNotifiedWorktree = async (
  { repoId, worktreeId, setup, startup, defaultTabs }: NotifiedWorktreeActivation,
  options: { allowRuntimeEnvironment: boolean }
): Promise<boolean> => {
  if (!options.allowRuntimeEnvironment && isRuntimeEnvironmentActive()) {
    return false
  }
  if (!repoId) {
    return activateAndRevealWorkspace(worktreeId) !== false
  }
  const existedBeforeFetch = Boolean(useAppStore.getState().getKnownWorktreeById(worktreeId))
  await useAppStore.getState().fetchWorktrees(repoId)
  const existsAfterFetch = Boolean(useAppStore.getState().getKnownWorktreeById(worktreeId))
  return (
    activateAndRevealWorktree(worktreeId, {
      ...(setup ? { setup } : {}),
      ...(startup ? { startup } : {}),
      ...(defaultTabs ? { defaultTabs } : {}),
      ...(!existedBeforeFetch && existsAfterFetch ? { sidebarRevealBehavior: 'auto' } : {}),
      notifyHostRuntime: false
    }) !== false
  )
}
```

Runtime stream callers keep passing the existing required-repository shape. Only the renderer-local notification path may omit `repoId`; do not modify `RuntimeClientEvent`.

- [ ] **Step 4: Focus only a current pane owned by the activated workspace**

Import and reuse `isCurrentKnownPaneKey` from `@/components/terminal-pane/terminal-notification-state`. Add this local function:

```ts
function focusCompletionNotificationSession(
  worktreeId: string,
  paneKey: string,
  executionHostId: ExecutionHostId
): void {
  const state = useAppStore.getState()
  if (!isCurrentKnownPaneKey(state, worktreeId, paneKey, executionHostId)) {
    return
  }
  const target = parsePaneKey(paneKey)
  if (!target) {
    return
  }
  activateTabAndFocusPane(target.tabId, target.leafId, {
    ackPaneKeyOnSuccess: paneKey,
    flashFocusedPane: true,
    scrollToBottomIfOutputSinceLastView: true
  })
}
```

Update the local IPC subscription so focus runs only after activation resolves:

```ts
window.api.ui.onActivateWorktree(
  ({ repoId, worktreeId, setup, startup, defaultTabs, notificationPaneKey, executionHostId }) => {
    const notificationClick = notificationPaneKey !== undefined
    const notificationExecutionHostId = normalizeExecutionHostId(executionHostId)
    void activateNotifiedWorktree(
      {
        type: 'activateWorktree',
        ...(repoId ? { repoId } : {}),
        worktreeId,
        ...(setup ? { setup } : {}),
        ...(startup ? { startup } : {}),
        ...(defaultTabs ? { defaultTabs } : {}),
        ...(notificationClick ? { notificationPaneKey } : {}),
        ...(notificationExecutionHostId ? { executionHostId: notificationExecutionHostId } : {})
      },
      { allowRuntimeEnvironment: notificationClick }
    )
      .then((activated) => {
        if (activated && notificationPaneKey && notificationExecutionHostId) {
          focusCompletionNotificationSession(
            worktreeId,
            notificationPaneKey,
            notificationExecutionHostId
          )
        }
      })
      .catch((error) => {
        console.error('Failed to activate notified worktree:', error)
      })
  }
)
```

This marker also lets clicks navigate client-visible remote workspaces without changing or echoing the remote stream.

- [ ] **Step 5: Run renderer tests and verify GREEN**

Run:

```bash
pnpm exec vitest run src/renderer/src/hooks/useIpcEvents-cli-worktree-activation.test.ts src/renderer/src/components/terminal-pane/use-notification-dispatch.test.ts src/renderer/src/lib/activate-tab-and-focus-pane.test.ts
```

Expected: PASS, including exact pane focus and both fallback cases.

- [ ] **Step 6: Commit Task 2**

```bash
git add src/renderer/src/hooks/useIpcEvents.ts src/renderer/src/hooks/useIpcEvents-cli-worktree-activation.test.ts
git commit -m "feat(notifications): enter the originating session on click"
```

### Task 3: Verify the complete change

**Files:**

- Verify only; no additional production files.

- [ ] **Step 1: Run focused notification coverage**

```bash
pnpm exec vitest run src/main/ipc/notifications-retention-lifecycle.test.ts src/renderer/src/hooks/useIpcEvents-cli-worktree-activation.test.ts src/renderer/src/components/terminal-pane/use-notification-dispatch.test.ts src/renderer/src/lib/activate-tab-and-focus-pane.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run repository-required checks**

```bash
pnpm lint
pnpm typecheck
pnpm test
ORCA_COMPUTER_MACOS_SIGN_IDENTITY=- pnpm build
```

Expected: all commands exit 0. Use the repository-supported ad-hoc identity only when the local Apple Development certificate would prompt for Keychain access.

- [ ] **Step 3: Review the final scope**

```bash
git diff origin/main...HEAD --check
git diff origin/main...HEAD --stat
git status --short --branch
```

Expected: only the design/plan documents and the six implementation/test files listed above are committed; unrelated `.superpowers/` and `graphify-out/` directories remain untracked and untouched.
