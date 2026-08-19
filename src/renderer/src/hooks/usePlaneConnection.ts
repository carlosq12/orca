import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { GlobalSettings } from '../../../shared/global-settings-types'
import type { PlaneConnectionStatus } from '../../../shared/plane-types'
import { planeStatus } from '@/runtime/runtime-plane-client'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'

const DISCONNECTED: PlaneConnectionStatus = { connected: false, viewer: null }

type PlaneConnectionState = {
  status: PlaneConnectionStatus
  checking: boolean
  error: string | null
}

type PlaneConnectionSettings = Pick<GlobalSettings, 'activeRuntimeEnvironmentId'> | null | undefined

/**
 * One shared connection state for every consumer.
 *
 * Why not per-hook state: the Tasks settings pane, the provider readiness hook,
 * the integration card and the Tasks surface all ask about the same connection.
 * With independent state, connecting from one of them left the others reporting
 * "Connect required" until their own effect happened to run again.
 */
let state: PlaneConnectionState = { status: DISCONNECTED, checking: true, error: null }
const listeners = new Set<() => void>()
// Collapses the mount-time refresh every consumer fires into a single request.
let inFlight: Promise<void> | null = null

function setState(next: PlaneConnectionState): void {
  state = next
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export async function refreshPlaneConnection(settings: PlaneConnectionSettings): Promise<void> {
  if (inFlight) {
    return inFlight
  }
  setState({ ...state, checking: true, error: null })
  inFlight = (async () => {
    try {
      setState({ status: await planeStatus(settings), checking: false, error: null })
    } catch (cause) {
      setState({
        status: DISCONNECTED,
        checking: false,
        error:
          cause instanceof Error
            ? cause.message
            : translate('auto.hooks.usePlaneConnection.failed', 'Unable to check Plane access')
      })
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

/** Test seam: drops the shared state so suites cannot leak into each other. */
export function resetPlaneConnectionState(): void {
  state = { status: DISCONNECTED, checking: true, error: null }
  inFlight = null
  listeners.clear()
}

export function usePlaneConnection(): PlaneConnectionState & { refresh: () => Promise<void> } {
  // Why: subscribing to the whole settings object re-created `refresh` on any
  // unrelated change (theme, terminal options, ...), re-firing the effect in
  // every consumer and flipping `checking` for a connection that had not moved.
  const activeRuntimeEnvironmentId = useAppStore(
    (appState) => appState.settings?.activeRuntimeEnvironmentId
  )
  const snapshot = useSyncExternalStore(subscribe, () => state)
  const refresh = useCallback(
    () => refreshPlaneConnection({ activeRuntimeEnvironmentId }),
    [activeRuntimeEnvironmentId]
  )

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { ...snapshot, refresh }
}
