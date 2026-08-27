import type { ReactNode } from 'react'
import { AlignStartVertical, Columns3, LayoutDashboard, Magnet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'

function CanvasToolbarAction({
  compact,
  label,
  icon,
  pressed,
  onClick
}: {
  compact: boolean
  label: string
  icon: ReactNode
  pressed?: boolean
  onClick: () => void
}): React.JSX.Element {
  const button = (
    <Button
      type="button"
      variant={pressed ? 'secondary' : 'ghost'}
      size={compact ? 'icon-xs' : 'xs'}
      aria-label={compact ? label : undefined}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {icon}
      {compact ? null : label}
    </Button>
  )
  if (!compact) {
    return button
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}

export function PaneCanvasToolbar({
  title,
  showSplitsButton,
  compactControls,
  alignActionsEnd,
  snapEnabled,
  toolbarContent,
  onShowSplits,
  onArrange,
  onToggleSnap
}: {
  title?: string
  showSplitsButton: boolean
  compactControls: boolean
  alignActionsEnd: boolean
  snapEnabled: boolean
  toolbarContent?: ReactNode
  onShowSplits: () => void
  onArrange: () => void
  onToggleSnap: () => void
}): React.JSX.Element {
  return (
    <div
      className="relative z-50 flex h-8 shrink-0 items-center gap-1 border-b border-border bg-card px-2"
      data-pane-canvas-toolbar="true"
      data-terminal-focus-release-surface="true"
    >
      <LayoutDashboard className="size-3.5 text-muted-foreground" />
      <span className="mr-2 text-xs font-medium text-foreground">
        {title ?? translate('auto.components.tab.group.TabGroupCanvasLayout.canvas', 'Canvas')}
      </span>
      {showSplitsButton ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          data-pane-canvas-toolbar-control="true"
          onClick={onShowSplits}
        >
          <Columns3 />
          {translate('auto.components.tab.group.TabGroupCanvasLayout.splits', 'Splits')}
        </Button>
      ) : null}
      <div
        className={`flex items-center gap-1${alignActionsEnd ? ' ml-auto' : ''}`}
        data-pane-canvas-toolbar-controls="true"
      >
        <CanvasToolbarAction
          compact={compactControls}
          label={translate('auto.components.tab.group.TabGroupCanvasLayout.arrange', 'Arrange')}
          icon={<AlignStartVertical />}
          onClick={onArrange}
        />
        <CanvasToolbarAction
          compact={compactControls}
          label={translate('auto.components.tab.group.TabGroupCanvasLayout.snap', 'Snap')}
          icon={<Magnet />}
          pressed={snapEnabled}
          onClick={onToggleSnap}
        />
        {toolbarContent}
      </div>
    </div>
  )
}
