import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { aiVaultSessionRgTargets } from '../../shared/ai-vault-session-rg-args'
import type { AiVaultSessionMessageRole } from '../../shared/ai-vault-session-message-hit'
import { collectTranscriptScopeTexts } from '../../shared/ai-vault-session-transcript-scope'

export const AI_VAULT_SESSION_MESSAGE_INDEX_MAX_UNITS = 2_000

export type AiVaultSessionMessageUnit = {
  seq: number
  role: AiVaultSessionMessageRole
  text: string
  byteOffset: number
  lineNumber: number
}

export async function extractAiVaultSessionMessageUnits(session: {
  agent: string
  filePath: string
}): Promise<AiVaultSessionMessageUnit[]> {
  const units: AiVaultSessionMessageUnit[] = []
  for (const filePath of aiVaultSessionRgTargets(session)) {
    await appendMessageUnitsFromTranscript(filePath, units)
    if (units.length >= AI_VAULT_SESSION_MESSAGE_INDEX_MAX_UNITS) {
      break
    }
  }
  return units
}

async function appendMessageUnitsFromTranscript(
  filePath: string,
  units: AiVaultSessionMessageUnit[]
): Promise<void> {
  const lines = createInterface({
    input: createReadStream(filePath, { encoding: 'utf-8' }),
    crlfDelay: Infinity
  })
  let byteOffset = 0
  let lineNumber = 0
  try {
    for await (const line of lines) {
      lineNumber += 1
      appendUnitsFromTranscriptLine(line, byteOffset, lineNumber, units)
      byteOffset += Buffer.byteLength(`${line}\n`, 'utf8')
      if (units.length >= AI_VAULT_SESSION_MESSAGE_INDEX_MAX_UNITS) {
        lines.close()
        return
      }
    }
  } catch {
    // Why: missing/unreadable transcripts stay off the FTS index; rg/card search still apply.
  }
}

function appendUnitsFromTranscriptLine(
  line: string,
  byteOffset: number,
  lineNumber: number,
  units: AiVaultSessionMessageUnit[]
): void {
  const trimmed = line.trim()
  if (!trimmed) {
    return
  }
  let record: unknown = trimmed
  try {
    record = JSON.parse(trimmed) as unknown
  } catch {
    pushUnit(units, 'user', trimmed, byteOffset, lineNumber)
    return
  }
  const texts = collectTranscriptScopeTexts(record)
  pushUnit(units, 'user', texts.user, byteOffset, lineNumber)
  pushUnit(units, 'assistant', texts.assistant, byteOffset, lineNumber)
  pushUnit(units, 'tool', texts.tool, byteOffset, lineNumber)
  pushUnit(units, 'error', texts.error, byteOffset, lineNumber)
}

function pushUnit(
  units: AiVaultSessionMessageUnit[],
  role: AiVaultSessionMessageRole,
  text: string,
  byteOffset: number,
  lineNumber: number
): void {
  const trimmed = text.trim()
  if (!trimmed || units.length >= AI_VAULT_SESSION_MESSAGE_INDEX_MAX_UNITS) {
    return
  }
  units.push({
    seq: units.length,
    role,
    text: trimmed.slice(0, 8_000),
    byteOffset,
    lineNumber
  })
}
