import { useEffect, useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import type { PlaneProject, PlaneWorkItem } from '../../../shared/plane-types'
import { PlaneIcon } from '@/components/icons/PlaneIcon'
import { PlaneConnectDialog } from '@/components/plane-connect-dialog'
import { TaskPagePlaneWorkItemList } from '@/components/task-page-plane-work-item-list'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { usePlaneConnection } from '@/hooks/usePlaneConnection'
import { translate } from '@/i18n/i18n'
import { planeListProjects, planeListWorkItems } from '@/runtime/runtime-plane-client'
import { useAppStore } from '@/store'

export function TaskPagePlaneSurface({
  onHide,
  onStartWorkspace
}: {
  onHide: () => void
  onStartWorkspace: (item: PlaneWorkItem) => void
}): React.JSX.Element {
  const settings = useAppStore((state) => state.settings)
  const { status, checking, error: statusError, refresh } = usePlaneConnection()
  const [connectOpen, setConnectOpen] = useState(false)
  const [projects, setProjects] = useState<PlaneProject[]>([])
  const [projectId, setProjectId] = useState('')
  const [items, setItems] = useState<PlaneWorkItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const project = projects.find((entry) => entry.id === projectId) ?? projects[0]

  useEffect(() => {
    if (!status.connected) {
      return
    }
    void planeListProjects(settings, {})
      .then((next) => {
        setProjects(next)
        setProjectId((current) => current || next[0]?.id || '')
      })
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : 'Unable to load projects')
      )
  }, [settings, status.connected])

  useEffect(() => {
    if (!project) {
      return
    }
    setLoading(true)
    setError(null)
    void planeListWorkItems(settings, { project, limit: 100 })
      .then((result) => setItems(result.items))
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : 'Unable to load work items')
      )
      .finally(() => setLoading(false))
  }, [project, refreshNonce, settings])

  if (checking) {
    return (
      <div className="flex justify-center py-14">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!status.connected) {
    return (
      <>
        <div className="mt-4 flex flex-col items-center rounded-md border border-border/50 bg-muted/50 px-6 py-14 text-center shadow-sm">
          <PlaneIcon className="mb-4 size-8 text-muted-foreground/60" />
          <p className="text-base font-medium">
            {translate(
              'auto.components.TaskPagePlaneSurface.connectTitle',
              'Connect your Plane workspace'
            )}
          </p>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            {statusError ??
              translate(
                'auto.components.TaskPagePlaneSurface.connectDescription',
                'Browse and start work from Plane work items directly from here.'
              )}
          </p>
          <div className="mt-5 flex gap-2">
            <Button onClick={() => setConnectOpen(true)}>
              {translate('auto.components.TaskPagePlaneSurface.connect', 'Connect Plane')}
            </Button>
            <Button variant="outline" onClick={onHide}>
              {translate('auto.components.TaskPagePlaneSurface.hide', 'Hide Plane')}
            </Button>
          </div>
        </div>
        <PlaneConnectDialog
          open={connectOpen}
          onOpenChange={setConnectOpen}
          onConnected={() => void refresh()}
        />
      </>
    )
  }

  return (
    <div className="flex min-h-0 max-h-full flex-col overflow-hidden rounded-md border border-border/50 bg-background shadow-sm">
      <div className="flex min-h-10 items-center justify-between gap-3 border-b border-border/50 bg-muted/35 px-3">
        <Select value={project?.id ?? ''} onValueChange={setProjectId}>
          <SelectTrigger className="h-8 w-56">
            <SelectValue
              placeholder={translate(
                'auto.components.TaskPagePlaneSurface.project',
                'Select project'
              )}
            />
          </SelectTrigger>
          <SelectContent>
            {projects.map((entry) => (
              <SelectItem key={entry.id} value={entry.id}>
                {entry.identifier} · {entry.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>
            {items.length} {translate('auto.components.TaskPagePlaneSurface.shown', 'shown')}
          </span>
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={() => setRefreshNonce((value) => value + 1)}
            aria-label={translate(
              'auto.components.TaskPagePlaneSurface.refresh',
              'Refresh Plane work items'
            )}
          >
            <RefreshCw />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek">
        {error ? (
          <p className="border-b border-border p-4 text-sm text-destructive">{error}</p>
        ) : null}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="animate-spin text-muted-foreground" />
          </div>
        ) : items.length ? (
          <TaskPagePlaneWorkItemList items={items} onStartWorkspace={onStartWorkspace} />
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {translate(
              'auto.components.TaskPagePlaneSurface.empty',
              'No work items found in this project.'
            )}
          </p>
        )}
      </div>
    </div>
  )
}
