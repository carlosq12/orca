import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { AlignStartVertical, Columns3, LayoutDashboard, SquareTerminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { focusTerminalTabSurface } from '@/lib/focus-terminal-tab-surface'
import { useAppStore } from '../../store'
import { closeTerminalTab } from '../terminal/terminal-tab-actions'
import { activateCanvasTerminal } from './activate-canvas-terminal'
import CanvasTerminalCard, { type CanvasTerminalItem } from './CanvasTerminalCard'
import { collectVisiblePaneCanvasTerminalIds, paneCanvasExtent } from './pane-canvas-extent'
import {
  arrangePaneCanvasBounds,
  PANE_CANVAS_DEFAULT_HEIGHT,
  PANE_CANVAS_DEFAULT_WIDTH,
  resolvePaneCanvasDrop,
  snapPaneCanvasBounds,
  type PaneCanvasBounds,
  type PaneCanvasWorkspaceState
} from './pane-canvas-layout-state'

const CANVAS_VISIBILITY_MARGIN_PX = 128

export default function TabGroupCanvasLayout({
  terminalItems,
  worktreeId,
  focusedTerminalTabId,
  canvasState,
  updateCanvasState,
  onVisibleTerminalTabIdsChange
}: {
  terminalItems: readonly CanvasTerminalItem[]
  worktreeId: string
  focusedTerminalTabId?: string
  canvasState: PaneCanvasWorkspaceState
  updateCanvasState: (
    updater: (current: PaneCanvasWorkspaceState) => PaneCanvasWorkspaceState
  ) => void
  onVisibleTerminalTabIdsChange: (terminalTabIds: ReadonlySet<string>) => void
}): React.JSX.Element {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const canvasContextPointRef = useRef({ x: 8, y: 8 })
  const canvasPanCleanupRef = useRef<(() => void) | null>(null)
  const terminalTabIds = useMemo(
    () => terminalItems.map((item) => item.terminalTabId),
    [terminalItems]
  )
  const boundsByTerminalTabId = canvasState.boundsByTerminalTabId
  const extent = paneCanvasExtent(boundsByTerminalTabId, 1280, 800)

  const publishViewportVisibility = useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) {
      onVisibleTerminalTabIdsChange(new Set(terminalTabIds))
      return
    }
    onVisibleTerminalTabIdsChange(
      collectVisiblePaneCanvasTerminalIds(
        terminalTabIds,
        boundsByTerminalTabId,
        viewport,
        CANVAS_VISIBILITY_MARGIN_PX
      )
    )
  }, [boundsByTerminalTabId, onVisibleTerminalTabIdsChange, terminalTabIds])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) {
      publishViewportVisibility()
      return
    }
    let frameId: number | null = null
    const schedulePublish = (): void => {
      if (frameId !== null) {
        return
      }
      frameId = requestAnimationFrame(() => {
        frameId = null
        publishViewportVisibility()
      })
    }
    publishViewportVisibility()
    const resizeObserver = new ResizeObserver(schedulePublish)
    resizeObserver.observe(viewport)
    viewport.addEventListener('scroll', schedulePublish, { passive: true })
    return () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId)
      }
      resizeObserver.disconnect()
      viewport.removeEventListener('scroll', schedulePublish)
    }
  }, [publishViewportVisibility])

  const commitBounds = useCallback(
    (terminalTabId: string, bounds: PaneCanvasBounds) => {
      updateCanvasState((current) => ({
        ...current,
        boundsByTerminalTabId: {
          ...current.boundsByTerminalTabId,
          [terminalTabId]: bounds
        }
      }))
    },
    [updateCanvasState]
  )

  const otherBoundsByTerminalTabId = useMemo<Record<string, PaneCanvasBounds[]>>(
    () =>
      Object.fromEntries(
        terminalTabIds.map((terminalTabId) => [
          terminalTabId,
          terminalTabIds
            .filter((candidateId) => candidateId !== terminalTabId)
            .map((candidateId) => boundsByTerminalTabId[candidateId])
            .filter((bounds): bounds is PaneCanvasBounds => bounds !== undefined)
        ])
      ),
    [boundsByTerminalTabId, terminalTabIds]
  )

  const activateTerminal = useCallback(
    (item: CanvasTerminalItem) => {
      activateCanvasTerminal({
        worktreeId,
        groupId: item.groupId,
        unifiedTabId: item.unifiedTabId,
        terminalTabId: item.terminalTabId
      })
      const activeLeafId =
        useAppStore.getState().terminalLayoutsByTabId[item.terminalTabId]?.activeLeafId ?? null
      requestAnimationFrame(() => focusTerminalTabSurface(item.terminalTabId, activeLeafId))
    },
    [worktreeId]
  )

  const leaveWorktreeIfEmpty = useCallback(() => {
    const store = useAppStore.getState()
    if (store.activeWorktreeId !== worktreeId) {
      return
    }
    if (store.reconcileWorktreeTabModel(worktreeId).renderableTabCount === 0) {
      store.setActiveWorktree(null)
    }
  }, [worktreeId])

  const createTerminal = useCallback(async (groupId: string): Promise<string | undefined> => {
    return await useAppStore.getState().openNewTerminalTabInActiveWorkspace(groupId)
  }, [])

  const createTerminalAt = useCallback(
    async (point: { x: number; y: number }) => {
      const sourceGroupId =
        terminalItems.find((item) => item.terminalTabId === focusedTerminalTabId)?.groupId ??
        terminalItems[0]?.groupId ??
        useAppStore.getState().activeGroupIdByWorktree[worktreeId]
      if (!sourceGroupId) {
        return
      }
      const created = await createTerminal(sourceGroupId)
      if (!created) {
        return
      }
      updateCanvasState((current) => {
        const others = Object.entries(current.boundsByTerminalTabId)
          .filter(([id]) => id !== created)
          .map(([, bounds]) => bounds)
        let nextBounds: PaneCanvasBounds = {
          x: Math.max(0, point.x),
          y: Math.max(0, point.y),
          width: PANE_CANVAS_DEFAULT_WIDTH,
          height: PANE_CANVAS_DEFAULT_HEIGHT
        }
        if (current.preferences.snap) {
          nextBounds = snapPaneCanvasBounds(nextBounds, others, 'move')
        }
        if (current.preferences.preventOverlap) {
          nextBounds = resolvePaneCanvasDrop(nextBounds, others)
        }
        return {
          ...current,
          boundsByTerminalTabId: { ...current.boundsByTerminalTabId, [created]: nextBounds }
        }
      })
    },
    [createTerminal, focusedTerminalTabId, terminalItems, updateCanvasState, worktreeId]
  )

  useEffect(
    () => () => {
      canvasPanCleanupRef.current?.()
    },
    []
  )

  const beginCanvasPan = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || canvasPanCleanupRef.current) {
      return
    }
    const viewport = viewportRef.current
    if (!viewport) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const surface = event.currentTarget
    const pointerId = event.pointerId
    const start = {
      x: event.clientX,
      y: event.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop
    }
    try {
      surface.setPointerCapture(pointerId)
    } catch {
      // Window listeners keep panning alive if Chromium refuses capture.
    }
    surface.style.cursor = 'grabbing'

    const move = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) {
        return
      }
      moveEvent.preventDefault()
      viewport.scrollLeft = start.scrollLeft - (moveEvent.clientX - start.x)
      viewport.scrollTop = start.scrollTop - (moveEvent.clientY - start.y)
    }
    let cleaned = false
    const cleanup = (): void => {
      if (cleaned) {
        return
      }
      cleaned = true
      try {
        if (surface.hasPointerCapture(pointerId)) {
          surface.releasePointerCapture(pointerId)
        }
      } catch {
        // The background can unmount during a drag.
      }
      surface.style.cursor = ''
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', finish, true)
      window.removeEventListener('pointercancel', finish, true)
      if (canvasPanCleanupRef.current === cleanup) {
        canvasPanCleanupRef.current = null
      }
    }
    const finish = (finishEvent: PointerEvent): void => {
      if (finishEvent.pointerId === pointerId) {
        cleanup()
      }
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', finish, true)
    window.addEventListener('pointercancel', finish, true)
    canvasPanCleanupRef.current = cleanup
  }, [])

  return (
    <div
      className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden border-l border-border bg-background"
      data-pane-canvas-root="true"
    >
      <div className="h-[4px] shrink-0 bg-card" data-terminal-focus-release-surface="true" />
      <div
        className="relative z-50 flex h-8 shrink-0 items-center gap-1 border-b border-border bg-card px-2"
        data-terminal-focus-release-surface="true"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <LayoutDashboard className="size-3.5 text-muted-foreground" />
        <span className="mr-2 text-xs font-medium text-foreground">
          {translate('auto.components.tab.group.TabGroupCanvasLayout.canvas', 'Canvas')}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => updateCanvasState((current) => ({ ...current, mode: 'split' }))}
        >
          <Columns3 />
          {translate('auto.components.tab.group.TabGroupCanvasLayout.splits', 'Splits')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            const width = viewportRef.current?.clientWidth ?? 1280
            updateCanvasState((current) => ({
              ...current,
              boundsByTerminalTabId: arrangePaneCanvasBounds(
                terminalTabIds,
                width,
                current.boundsByTerminalTabId
              )
            }))
          }}
        >
          <AlignStartVertical />
          {translate('auto.components.tab.group.TabGroupCanvasLayout.arrange', 'Arrange')}
        </Button>
        <Button
          type="button"
          variant={canvasState.preferences.snap ? 'secondary' : 'ghost'}
          size="xs"
          aria-pressed={canvasState.preferences.snap}
          onClick={() =>
            updateCanvasState((current) => ({
              ...current,
              preferences: { ...current.preferences, snap: !current.preferences.snap }
            }))
          }
        >
          {translate('auto.components.tab.group.TabGroupCanvasLayout.snap', 'Snap')}
        </Button>
        <Button
          type="button"
          variant={canvasState.preferences.preventOverlap ? 'secondary' : 'ghost'}
          size="xs"
          aria-pressed={canvasState.preferences.preventOverlap}
          onClick={() =>
            updateCanvasState((current) => ({
              ...current,
              preferences: {
                ...current.preferences,
                preventOverlap: !current.preferences.preventOverlap
              }
            }))
          }
        >
          {translate('auto.components.tab.group.TabGroupCanvasLayout.noOverlap', 'No overlap')}
        </Button>
      </div>
      <div
        ref={viewportRef}
        className="scrollbar-sleek relative flex-1 min-h-0 min-w-0 overflow-auto overscroll-contain"
        data-pane-canvas-viewport="true"
        data-terminal-focus-release-surface="true"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <div
          className="relative"
          style={{ width: extent.width, height: extent.height }}
          data-pane-canvas-surface="true"
        >
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <div
                className="absolute inset-0 cursor-grab"
                data-pane-canvas-background="true"
                data-terminal-focus-release-surface="true"
                style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                onPointerDown={beginCanvasPan}
                onContextMenu={(event) => {
                  const viewport = viewportRef.current
                  if (!viewport) {
                    return
                  }
                  const rect = viewport.getBoundingClientRect()
                  canvasContextPointRef.current = {
                    x: viewport.scrollLeft + event.clientX - rect.left,
                    y: viewport.scrollTop + event.clientY - rect.top
                  }
                }}
              />
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem
                onSelect={() => void createTerminalAt(canvasContextPointRef.current)}
              >
                <SquareTerminal className="size-4" />
                {translate(
                  'auto.components.tab.group.TabGroupCanvasLayout.newTerminalHere',
                  'New terminal here'
                )}
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
          {terminalItems.map((item) => {
            const bounds = boundsByTerminalTabId[item.terminalTabId]
            if (!bounds) {
              return null
            }
            return (
              <CanvasTerminalCard
                key={item.terminalTabId}
                item={item}
                worktreeId={worktreeId}
                bounds={bounds}
                otherBounds={otherBoundsByTerminalTabId[item.terminalTabId] ?? []}
                isFocused={item.terminalTabId === focusedTerminalTabId}
                canvasState={canvasState}
                onActivate={activateTerminal}
                onCreateTerminal={createTerminal}
                onClose={(terminalTabId) =>
                  closeTerminalTab(terminalTabId, { onClosed: leaveWorktreeIfEmpty })
                }
                onCommitBounds={(nextBounds) => commitBounds(item.terminalTabId, nextBounds)}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}
