import type React from 'react'
import { LoaderCircle, Search, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'

export function AiVaultSearchField({
  query,
  loading,
  aiEnabled,
  aiLoading,
  usedModel,
  onQueryChange,
  onAiEnabledChange,
  onAiSearch
}: {
  query: string
  loading: boolean
  aiEnabled: boolean
  aiLoading: boolean
  usedModel: boolean
  onQueryChange: (query: string) => void
  onAiEnabledChange: (enabled: boolean) => void
  onAiSearch: () => void
}): React.JSX.Element {
  return (
    <div className="mt-2">
      <div className="flex h-8 items-center gap-1.5 rounded-md border border-sidebar-border bg-input/50 px-2 focus-within:border-sidebar-ring focus-within:ring-[2px] focus-within:ring-sidebar-ring/30">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && aiEnabled && query.trim()) {
              event.preventDefault()
              onAiSearch()
            }
          }}
          placeholder={
            aiEnabled
              ? translate(
                  'auto.components.right.sidebar.AiVaultPanel.askPastSessions',
                  'Ask about past sessions'
                )
              : translate(
                  'auto.components.right.sidebar.AiVaultPanel.searchSessions',
                  'Search sessions'
                )
          }
          className="min-w-0 flex-1 bg-transparent py-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground/50"
          spellCheck={false}
        />
        {loading || aiLoading ? (
          <LoaderCircle className="size-3 animate-spin text-muted-foreground" />
        ) : null}
        {query ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-5 rounded-sm text-muted-foreground hover:text-foreground"
            onClick={() => onQueryChange('')}
            aria-label={translate(
              'auto.components.right.sidebar.AiVaultPanel.clearSearch',
              'Clear search'
            )}
          >
            <X className="size-3" />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={cn(
            'size-5 rounded-sm',
            aiEnabled
              ? 'text-foreground hover:text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          )}
          aria-pressed={aiEnabled}
          aria-label={translate('auto.components.right.sidebar.AiVaultPanel.aiSearch', 'AI search')}
          onClick={() => {
            if (aiEnabled && query.trim()) {
              onAiSearch()
              return
            }
            onAiEnabledChange(!aiEnabled)
          }}
        >
          <Sparkles className="size-3" />
        </Button>
      </div>
      {aiEnabled ? (
        <div className="mt-1 truncate text-[11px] text-muted-foreground">
          {usedModel
            ? translate(
                'auto.components.right.sidebar.AiVaultPanel.aiRankedSessions',
                'AI ranked these sessions'
              )
            : translate(
                'auto.components.right.sidebar.AiVaultPanel.aiSearchHint',
                'Press Enter to rank with the auto-rename agent'
              )}
        </div>
      ) : null}
    </div>
  )
}
