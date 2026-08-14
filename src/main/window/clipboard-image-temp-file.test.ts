import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authorizeExternalPath, writeFile } = vi.hoisted(() => ({
  authorizeExternalPath: vi.fn(),
  writeFile: vi.fn()
}))

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
vi.mock('node:fs/promises', () => ({ default: { writeFile } }))
vi.mock('../ipc/filesystem-auth', () => ({ authorizeExternalPath }))
vi.mock('../providers/ssh-filesystem-dispatch', () => ({
  requireSshFilesystemProvider: vi.fn()
}))

import { saveClipboardImageBufferAsTempFile } from './clipboard-image-temp-file'

describe('saveClipboardImageBufferAsTempFile', () => {
  beforeEach(() => vi.clearAllMocks())

  it('authorizes a local clipboard image for renderer reads after writing it', async () => {
    const filePath = await saveClipboardImageBufferAsTempFile(Buffer.from('png'))

    expect(writeFile).toHaveBeenCalledWith(filePath, Buffer.from('png'))
    expect(authorizeExternalPath).toHaveBeenCalledWith(filePath)
  })
})
