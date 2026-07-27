import { getManagedAgentHookStatuses } from '../../../agent-hooks/managed-agent-hook-controls'
import { getActiveSshAgentHookInstallReports } from '../../../ipc/ssh'
import { defineMethod, type RpcMethod } from '../core'

/** RPC methods that expose local and SSH-host managed-hook install state. */
export const AGENT_HOOK_METHODS: RpcMethod[] = [
  defineMethod({
    // Why: only the runtime owns SSH sessions and can report where their hooks landed (#8711).
    name: 'agentHooks.status',
    params: null,
    handler: () => ({
      local: getManagedAgentHookStatuses(),
      remotes: getActiveSshAgentHookInstallReports()
    })
  })
]
