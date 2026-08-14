import { settingsForRuntimeOwner } from '@/runtime/runtime-rpc-client'
import type { NativeChatFileLinkContext } from './native-chat-file-link'
import type { NativeChatImageLoadContext } from './NativeChatImageAttachments'
import type { NativeChatAttachmentOwner } from './native-chat-attachment-upload'

export function nativeChatComposerImageLoadContext(
  owner: NativeChatAttachmentOwner | undefined
): NativeChatImageLoadContext | undefined {
  return owner?.kind === 'ssh'
    ? { connectionId: owner.connectionId }
    : owner?.kind === 'local'
      ? undefined
      : { disabled: true }
}

export function nativeChatImageLoadContext(
  context: NativeChatFileLinkContext | null
): NativeChatImageLoadContext {
  return context
    ? {
        runtimeContext: {
          settings: settingsForRuntimeOwner(undefined, context.runtimeEnvironmentId),
          worktreeId: context.worktreeId,
          worktreePath: context.worktreePath
        }
      }
    : { disabled: true }
}
