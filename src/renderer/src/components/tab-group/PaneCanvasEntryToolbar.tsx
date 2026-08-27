import { Columns3, LayoutDashboard } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'

export default function PaneCanvasEntryToolbar({
  onOpenCanvas
}: {
  onOpenCanvas: () => void
}): React.JSX.Element {
  return (
    <div
      className="flex h-8 shrink-0 items-center gap-1 border-b border-border bg-card px-2"
      data-terminal-focus-release-surface="true"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <Columns3 className="size-3.5 text-muted-foreground" />
      <span className="mr-2 text-xs font-medium text-foreground">
        {translate('auto.components.tab.group.TabGroupCanvasLayout.splits', 'Splits')}
      </span>
      <Button type="button" variant="ghost" size="xs" onClick={onOpenCanvas}>
        <LayoutDashboard />
        {translate('auto.components.tab.group.TabGroupCanvasLayout.canvas', 'Canvas')}
      </Button>
    </div>
  )
}
