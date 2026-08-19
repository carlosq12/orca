import { useCallback, useEffect, useState } from 'react'
import type { PlaneConnectionStatus } from '../../../shared/plane-types'
import { planeStatus } from '@/runtime/runtime-plane-client'
import { useAppStore } from '@/store'

const DISCONNECTED: PlaneConnectionStatus = { connected: false, viewer: null }

export function usePlaneConnection(): {
  status: PlaneConnectionStatus
  checking: boolean
  error: string | null
  refresh: () => Promise<void>
} {
  const settings = useAppStore((state) => state.settings)
  const [status, setStatus] = useState(DISCONNECTED)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    setChecking(true)
    setError(null)
    try {
      setStatus(await planeStatus(settings))
    } catch (cause) {
      setStatus(DISCONNECTED)
      setError(cause instanceof Error ? cause.message : 'Unable to check Plane access')
    } finally {
      setChecking(false)
    }
  }, [settings])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { status, checking, error, refresh }
}
