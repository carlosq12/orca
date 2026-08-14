import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ChevronRight, LoaderCircle } from 'lucide-react'
import type { CommentMarkdownLinkClickHandler } from '@/components/sidebar/CommentMarkdown'
import { AgentIcon } from '@/lib/agent-catalog'
import { agentTypeToIconAgent } from '@/lib/agent-status'
import { cn } from '@/lib/utils'
import { translate } from '@/i18n/i18n'
import type { NativeChatMessage } from '../../../../shared/native-chat-types'
import type { NativeChatLiveSession } from './use-native-chat-live-session'
import {
  buildNativeChatConversationItems,
  type NativeChatConversationItem
} from './native-chat-message-grouping'
import { stripNoiseMessages } from './native-chat-noise'
import { isNearBottom, shouldShowJumpToLatest, type ScrollGeometry } from './native-chat-autoscroll'
import { NATIVE_CHAT_STREAMING_ID } from '../../../../shared/native-chat-streaming'
import {
  ActivityKindIcon,
  RoomActivityDetails,
  RoomCompletedActivityTimeline
} from '../rooms/RoomActivityTimeline'
import { buildRoomActivitySections } from '../rooms/room-activity-timeline'
import { briefToolArg } from '../../../../shared/native-chat-tool-summary'
import { isSubagentToolName, nativeChatToolLabel } from '../../../../shared/native-chat-tool-name'
import { NativeChatMessageRow } from './NativeChatMessageRow'
import { AgentSubagentTurnLink } from '../agent-subagents/AgentSubagentContext'
import type { NativeChatImageLoadContext } from './NativeChatImageAttachments'

function geometryOf(el: HTMLElement): ScrollGeometry {
  return { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
}

function TypingIndicatorRow(): React.JSX.Element {
  return (
    <div
      className="flex items-center justify-start"
      aria-label={translate('components.native-chat.status.responding', 'Agent is responding')}
      aria-live="polite"
    >
      <div className="flex h-8 items-center gap-1.5 text-muted-foreground">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 animate-bounce rounded-full bg-muted-foreground/70"
            // Stagger the three dots so they ripple rather than pulse in unison.
            style={{ animationDelay: `${i * 160}ms` }}
          />
        ))}
      </div>
    </div>
  )
}

function NativeChatLiveActivity({
  messages,
  startedAt
}: {
  messages: NativeChatMessage[]
  startedAt: number | null
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(true)
  const [now, setNow] = useState(Date.now())
  const sections = useMemo(() => buildRoomActivitySections(messages), [messages])
  const latest = sections.at(-1)
  const latestTool = latest?.kind === 'tools' ? latest.tools.at(-1) : null
  const subagentTool = latestTool ? isSubagentToolName(latestTool.call.name) : false
  const label = latestTool
    ? subagentTool
      ? nativeChatToolLabel(latestTool.call.name)
      : liveActivityLabel(latestTool.kind)
    : 'Thinking'
  const detail = latestTool && !subagentTool ? briefToolArg(latestTool.call.input) : null

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="mb-2 border-b border-border/60 pb-2">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
        className="flex max-w-full items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
      >
        {latestTool ? (
          <ActivityKindIcon kind={latestTool.kind} />
        ) : (
          <LoaderCircle className="size-3.5 shrink-0 animate-spin" />
        )}
        <span className="shrink-0">{label}</span>
        {detail ? <span className="truncate font-mono">· {detail}</span> : null}
        {startedAt != null ? (
          <span className="shrink-0 text-muted-foreground/70">
            · {formatElapsed(startedAt, now)}
          </span>
        ) : null}
        <ChevronRight
          className={cn('size-3.5 shrink-0 transition-transform', expanded && 'rotate-90')}
        />
      </button>
      {expanded && messages.length > 0 ? <RoomActivityDetails messages={messages} /> : null}
    </div>
  )
}

function liveActivityLabel(kind: Parameters<typeof ActivityKindIcon>[0]['kind']): string {
  const labels = {
    editing: 'Editing file',
    command: 'Running command',
    reading: 'Reading file',
    searching: 'Searching code',
    web: 'Searching the web'
  } as const
  return labels[kind] ?? 'Thinking'
}

function formatElapsed(startedAt: number, completedAt: number): string {
  const seconds = Math.max(1, Math.round((completedAt - startedAt) / 1_000))
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`
}

function AssistantTurnRow({
  item,
  agent,
  assistantLabel,
  expandSignal,
  onScrollMessageToTop,
  onLinkClick,
  allowFileUriLinks,
  subagentSourceKey,
  imageLoadContext
}: {
  item: Extract<NativeChatConversationItem, { kind: 'assistant-turn' }>
  agent: NativeChatLiveSession['agent']
  assistantLabel?: string
  expandSignal: boolean
  onScrollMessageToTop: (el: HTMLElement) => void
  onLinkClick?: CommentMarkdownLinkClickHandler
  allowFileUriLinks: boolean
  subagentSourceKey?: string
  imageLoadContext?: NativeChatImageLoadContext
}): React.JSX.Element {
  const iconAgent = agentTypeToIconAgent(agent)
  const showActivity = item.activityMessages.length > 0
  return (
    <article className="flex min-w-0 items-start gap-3">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card">
        <AgentIcon agent={iconAgent} size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 text-xs font-semibold text-foreground">
          {assistantLabel ?? `@${agent}`}
        </div>
        {item.working ? (
          showActivity ? (
            <NativeChatLiveActivity messages={item.activityMessages} startedAt={item.startedAt} />
          ) : item.finalMessage ? null : (
            <TypingIndicatorRow />
          )
        ) : showActivity && item.startedAt != null && item.completedAt != null ? (
          <RoomCompletedActivityTimeline
            activity={{
              state: 'completed',
              messages: item.activityMessages,
              startedAt: item.startedAt,
              completedAt: item.completedAt
            }}
          />
        ) : showActivity ? (
          <RoomActivityDetails messages={item.activityMessages} />
        ) : null}
        {subagentSourceKey ? (
          <AgentSubagentTurnLink
            sourceKey={subagentSourceKey}
            startedAt={item.startedAt}
            completedAt={item.completedAt}
            messages={item.activityMessages}
          />
        ) : null}
        {item.finalMessage ? (
          <NativeChatMessageRow
            message={item.finalMessage}
            expandSignal={expandSignal}
            onScrollMessageToTop={onScrollMessageToTop}
            onLinkClick={onLinkClick}
            allowFileUriLinks={allowFileUriLinks}
            imageLoadContext={imageLoadContext}
          />
        ) : null}
      </div>
    </article>
  )
}

export function NativeChatMessageList({
  session,
  isWorking,
  expandSignal,
  fontScale,
  workingStartedAt = null,
  onLinkClick,
  allowFileUriLinks = false,
  failedDeliveryMessageIds,
  subagentSourceKey,
  assistantLabel,
  imageLoadContext
}: {
  session: NativeChatLiveSession
  isWorking: boolean
  /** Toolbar-driven desired open state for every tool run; each flip re-syncs. */
  expandSignal: boolean
  /** Chat-only text multiplier (1 = default), driven by the zoom shortcuts. */
  fontScale: number
  /** Authoritative hook epoch for the current turn, when available. */
  workingStartedAt?: number | null
  onLinkClick?: CommentMarkdownLinkClickHandler
  allowFileUriLinks?: boolean
  failedDeliveryMessageIds?: ReadonlySet<string>
  subagentSourceKey?: string
  assistantLabel?: string
  imageLoadContext?: NativeChatImageLoadContext
}): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [stuckToBottom, setStuckToBottom] = useState(true)
  const [showJump, setShowJump] = useState(false)

  // Why: mirror stuck state into a ref so the auto-scroll layout effect can read
  // it without depending on it — depending on stuckToBottom (which scrollToBottom
  // sets) would re-fire the effect in a self-loop.
  const stuckToBottomRef = useRef(stuckToBottom)
  stuckToBottomRef.current = stuckToBottom

  const { hasMore, loadingEarlier, loadEarlier } = session

  // Strip harness noise before grouping every assistant generation into one
  // chronological activity + final-answer turn.
  const conversationItems = useMemo(
    () =>
      buildNativeChatConversationItems(
        stripNoiseMessages(session.messages),
        isWorking,
        workingStartedAt
      ),
    [session.messages, isWorking, workingStartedAt]
  )
  const showTypingIndicator =
    isWorking &&
    !session.messages.some((message) => message.id === NATIVE_CHAT_STREAMING_ID) &&
    !conversationItems.some((item) => item.kind === 'assistant-turn' && item.working)

  // When an older page prepends, the scroll content grows above the viewport.
  // Capture the pre-render scroll height so the layout effect can restore the
  // user's position (no jump) instead of letting the browser keep scrollTop.
  const prependAnchorRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null)

  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) {
      return
    }
    const geometry = geometryOf(el)
    const stick = isNearBottom(geometry)
    setStuckToBottom(stick)
    setShowJump(shouldShowJumpToLatest(stick, geometry))
    // Near the top — page in older history, anchoring the current position so the
    // prepend doesn't yank the view.
    if (geometry.scrollTop < 80 && hasMore && !loadingEarlier) {
      prependAnchorRef.current = { scrollHeight: el.scrollHeight, scrollTop: el.scrollTop }
      loadEarlier()
    }
  }, [hasMore, loadingEarlier, loadEarlier])

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current
    if (!el) {
      return
    }
    el.scrollTop = el.scrollHeight
    setStuckToBottom(true)
    setShowJump(false)
  }, [])

  // Align a single message's top to the top of the scroll viewport.
  const scrollMessageToTop = useCallback((el: HTMLElement) => {
    const container = scrollRef.current
    if (!container) {
      return
    }
    // Detach synchronously (not just via the pending onScroll) so an in-place
    // streaming growth can't re-pin to the bottom mid-flight and fight this
    // deliberate scroll. The ref is what the resize observer reads.
    stuckToBottomRef.current = false
    setStuckToBottom(false)
    const delta = el.getBoundingClientRect().top - container.getBoundingClientRect().top
    container.scrollTo({ top: container.scrollTop + delta, behavior: 'smooth' })
  }, [])

  // Re-pin to the bottom when new content arrives, but only if the user hasn't
  // scrolled up. Layout effect so the jump happens before paint (no flicker).
  // When an older page just prepended, restore the prior position instead.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && prependAnchorRef.current) {
      // Preserve the viewport: shift scrollTop by however much taller the content
      // got, so the message the user was reading stays put.
      const grew = el.scrollHeight - prependAnchorRef.current.scrollHeight
      el.scrollTop = prependAnchorRef.current.scrollTop + grew
      prependAnchorRef.current = null
      return
    }
    if (stuckToBottomRef.current) {
      scrollToBottom()
    }
  }, [conversationItems.length, isWorking, showTypingIndicator, scrollToBottom])

  // Content growing without a message-count change (a streaming assistant turn
  // extends its own message in place) never re-fires the layout effect above.
  // Observe the container so those in-place growths still re-pin: stay glued to
  // the bottom while stuck, otherwise just refresh the jump affordance. This is
  // what removes most "Jump to latest" clicks during a live response.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => {
      if (stuckToBottomRef.current) {
        scrollToBottom()
      } else {
        handleScroll()
      }
    })
    // Observe the growing content, not just the fixed-height viewport, so an
    // in-place streaming growth is seen; also watch the viewport for reflows.
    observer.observe(el)
    if (contentRef.current) {
      observer.observe(contentRef.current)
    }
    return () => observer.disconnect()
  }, [handleScroll, scrollToBottom])

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="scrollbar-sleek h-full overflow-y-auto px-3 pt-10 pb-4 sm:px-4"
      >
        <div
          ref={contentRef}
          // Why: same max width as the composer column; horizontal inset comes
          // from the scroll container so content aligns with the composer field.
          className="mx-auto flex w-full max-w-4xl flex-col gap-5"
          // Why: `zoom` scales the chat transcript's text and layout together,
          // scoped to this container so the rest of the app is untouched. It's
          // the desktop analog of the mobile pinch-zoom (Chromium/Electron only).
          style={{ zoom: fontScale }}
        >
          {hasMore ? (
            <div className="flex justify-center py-1">
              <button
                type="button"
                onClick={loadEarlier}
                disabled={loadingEarlier}
                className="rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
              >
                {loadingEarlier
                  ? translate('components.native-chat.loadingEarlier', 'Loading…')
                  : translate('components.native-chat.loadEarlier', 'Load earlier messages')}
              </button>
            </div>
          ) : null}
          {conversationItems.map((item) =>
            item.kind === 'assistant-turn' ? (
              <AssistantTurnRow
                key={item.id}
                item={item}
                agent={session.agent}
                assistantLabel={assistantLabel}
                expandSignal={expandSignal}
                onScrollMessageToTop={scrollMessageToTop}
                onLinkClick={onLinkClick}
                allowFileUriLinks={allowFileUriLinks}
                subagentSourceKey={subagentSourceKey}
                imageLoadContext={imageLoadContext}
              />
            ) : (
              <NativeChatMessageRow
                key={item.id}
                message={item.message}
                expandSignal={expandSignal}
                onScrollMessageToTop={scrollMessageToTop}
                onLinkClick={onLinkClick}
                allowFileUriLinks={allowFileUriLinks}
                deliveryFailed={failedDeliveryMessageIds?.has(item.message.id) === true}
                imageLoadContext={imageLoadContext}
              />
            )
          )}
          {showTypingIndicator ? <TypingIndicatorRow /> : null}
        </div>
      </div>
      {showJump ? (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label={translate('components.native-chat.jumpToLatest', 'Jump to latest')}
          className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowDown className="size-3.5" />
          <span>{translate('components.native-chat.jumpToLatest', 'Jump to latest')}</span>
        </button>
      ) : null}
    </div>
  )
}
