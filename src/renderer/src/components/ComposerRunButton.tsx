import type { ReactNode } from 'react'
import { ArrowUp, Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'

export type ComposerRunMode = 'send' | 'stop' | 'resume'

export function ComposerRunButton({
  mode,
  label,
  disabled,
  onClick,
  sendIcon
}: {
  mode: ComposerRunMode
  label: string
  disabled: boolean
  onClick?: () => void
  sendIcon?: ReactNode
}): React.JSX.Element {
  return (
    <Button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      variant={mode === 'stop' ? 'secondary' : 'default'}
      size="icon-sm"
      className="rounded-full pointer-coarse:size-10"
    >
      {mode === 'stop' ? (
        <Square className="size-3.5 fill-current" />
      ) : mode === 'resume' ? (
        <Play className="size-4 fill-current" />
      ) : (
        (sendIcon ?? <ArrowUp className="size-4" />)
      )}
    </Button>
  )
}
