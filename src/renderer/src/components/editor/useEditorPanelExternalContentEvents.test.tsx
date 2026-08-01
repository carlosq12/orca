// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { OpenFile } from '@/store/slices/editor'
import { ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT } from './editor-autosave'
import { useEditorPanelExternalContentEvents } from './useEditorPanelExternalContentEvents'

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function createDiffFile(): OpenFile {
  return {
    id: 'wt-1::diff::unstaged::file.ts',
    filePath: '/repo/file.ts',
    relativePath: 'file.ts',
    worktreeId: 'wt-1',
    language: 'typescript',
    isDirty: false,
    mode: 'diff',
    diffSource: 'unstaged'
  }
}

describe('useEditorPanelExternalContentEvents', () => {
  it('requests a model reload after the replacement diff resolves', async () => {
    const file = createDiffFile()
    const replacement = createDeferred<boolean>()
    const loadDiffContent = vi.fn().mockReturnValue(replacement.promise)
    const requestDiffContentReload = vi.fn()

    renderHook(() =>
      useEditorPanelExternalContentEvents({
        loadDiffContent,
        loadFileContent: vi.fn(),
        openFilesRef: { current: [file] },
        editorViewModeRef: { current: {} },
        setFileContents: vi.fn(),
        setDiffContents: vi.fn(),
        requestDiffContentReload
      })
    )

    act(() => {
      window.dispatchEvent(
        new CustomEvent(ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT, {
          detail: {
            worktreeId: file.worktreeId,
            worktreePath: '/repo',
            relativePath: file.relativePath
          }
        })
      )
    })
    expect(loadDiffContent).toHaveBeenCalledWith(file, { force: true })
    expect(requestDiffContentReload).not.toHaveBeenCalled()

    await act(async () => {
      replacement.resolve(true)
      await replacement.promise
    })
    expect(requestDiffContentReload).toHaveBeenCalledWith(file.id)
  })
})
