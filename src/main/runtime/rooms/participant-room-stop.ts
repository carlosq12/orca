import type { RoomHarnessAgent } from '../../../shared/rooms'
import type { RoomDatabase } from './database'
import type { RoomHarnessAdapter } from './harness-adapter'
import { roomParticipantHarnessBinding } from './participant-harness-binding'
import type { RoomTranscriptBridge } from './transcript-bridge'

export async function stopRoomParticipants(
  roomId: string,
  db: RoomDatabase,
  adapters: Record<RoomHarnessAgent, RoomHarnessAdapter>,
  transcriptBridge: RoomTranscriptBridge
): Promise<() => void> {
  const participants = db.participants.list(roomId)
  await Promise.all(
    participants.map(async (participant) => {
      transcriptBridge.disposeParticipant(participant.id)
      const binding = roomParticipantHarnessBinding(participant)
      if (participant.agent && binding && participant.state !== 'sleeping') {
        await adapters[participant.agent].stop(binding)
      }
    })
  )
  const participantIds = participants.map((participant) => participant.id)
  return () => transcriptBridge.forgetParticipants(participantIds)
}
