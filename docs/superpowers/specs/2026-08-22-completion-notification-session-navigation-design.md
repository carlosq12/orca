# Completion Notification Session Navigation Design

Issue: [#15943](https://github.com/stablyai/orca/issues/15943)

## Problem

Orca currently handles a completion-notification click by sending separate workspace-activation and terminal-focus events. Workspace activation may fetch and hydrate project state asynchronously, so the focus event can run before the originating session is ready. The click may foreground Orca or open the correct project without reliably entering the terminal or native chat session that produced the notification.

## Goals

- Treat a completion-notification click as one ordered navigation intent.
- Open the originating terminal tab and split pane when that session still exists.
- Preserve the tab's current terminal or native chat view mode.
- If the session was closed, open the corresponding project and keep its current session selected.
- Support git worktrees and folder workspaces without changing the remote wire protocol.

## Non-goals

- Recreating a closed session.
- Changing notification content, sound, cooldown, or delivery rules.
- Adding navigation for test or plugin notifications without a workspace target.
- Adding a new remote stream opcode or changing execution-host ownership.

## Approach

Extend the renderer-local `ui:activateWorktree` payload with an optional notification pane target and make its repository id optional only for folder-workspace notification clicks. Existing CLI callers continue to provide a repository id. The main process sends one activation event on notification click instead of immediately following it with a separate `ui:focusTerminal` event.

The renderer completes the existing workspace activation path first. For git worktrees it keeps the current repository refresh and activation sequence. For folder workspace keys it uses the existing generic workspace activation path and does not require a repository id. After activation, it resolves the stable pane key against current store state and verifies that the pane still belongs to the requested workspace. A valid target is selected with the existing `activateTabAndFocusPane` path, which keeps the tab's terminal/native-chat view mode and retains the current focus flash, acknowledgement, and scroll behavior.

The optional pane target remains local to Electron IPC. `RuntimeClientEvent` and paired client/server stream payloads remain unchanged.

## Data Flow

1. The renderer dispatches a completion notification with `worktreeId` and stable `paneKey`.
2. The main process retains the native notification and binds its click handler.
3. On click, the main process restores and focuses Orca, then sends one `ui:activateWorktree` event containing the workspace id and optional notification pane target.
4. The renderer loads and activates the target workspace through the existing canonical activation path.
5. After activation, the renderer resolves the pane key:
   - If the tab and leaf still exist under the target workspace, it activates and focuses that session.
   - If the target is missing, malformed, or belongs to another workspace, it leaves the workspace's current session selected.

## Error and Compatibility Behavior

- A destroyed or unavailable trusted renderer window keeps the existing no-op behavior.
- A closed or stale pane never redirects to a sibling session and is never recreated.
- Folder workspace clicks do not depend on the `repoId::path` worktree-id format.
- Native notification APIs and local renderer IPC are shared across macOS, Linux, and Windows; platform-specific foreground behavior remains unchanged.
- SSH and paired-runtime execution ownership does not move. Navigation consumes client-visible workspace and pane ids only, with no remote wire change.

## Testing

- Main-process notification test: one click emits a single activation event carrying the pane target.
- Renderer test: asynchronous git-worktree activation completes before exact tab/pane focus.
- Renderer test: a valid target preserves the existing terminal or native chat view mode through the shared activation helper.
- Renderer test: a missing, stale, or cross-workspace pane target activates only the requested project.
- Renderer test: a folder workspace target activates and focuses without a repository id.
