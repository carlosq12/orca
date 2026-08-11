import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import type { HistoryState } from './native-chat-composer-state'

export function useNativeChatDraftFieldEvents(args: {
  draft: string
  isComposingRef: MutableRefObject<boolean>
  setDraft: (value: string) => void
  setHistory: Dispatch<SetStateAction<HistoryState>>
  setActiveSuggestion: Dispatch<SetStateAction<number>>
  syncCaret: (element: HTMLTextAreaElement) => void
  handleDraftOrCaretChange: (value: string, caret: number) => void
}) {
  const {
    draft,
    isComposingRef,
    setDraft,
    setHistory,
    setActiveSuggestion,
    syncCaret,
    handleDraftOrCaretChange
  } = args
  const onDraftChange = useCallback(
    (value: string, element: HTMLTextAreaElement) => {
      setDraft(value)
      setHistory((prev) => ({ entries: prev.entries, index: null }))
      syncCaret(element)
      handleDraftOrCaretChange(value, element.selectionStart ?? value.length)
      setActiveSuggestion(0)
    },
    [handleDraftOrCaretChange, setActiveSuggestion, setDraft, setHistory, syncCaret]
  )
  return {
    onDraftChange,
    onTextareaSelect: (element: HTMLTextAreaElement) => {
      syncCaret(element)
      handleDraftOrCaretChange(element.value, element.selectionStart ?? element.value.length)
      setActiveSuggestion(0)
    },
    onCompositionStart: () => {
      isComposingRef.current = true
    },
    onCompositionEnd: (event: React.CompositionEvent<HTMLTextAreaElement>) => {
      isComposingRef.current = false
      if (event.currentTarget.value !== draft) {
        onDraftChange(event.currentTarget.value, event.currentTarget)
      }
    }
  }
}
