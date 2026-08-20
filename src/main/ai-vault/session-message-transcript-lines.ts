import { readFile } from 'node:fs/promises'

export type AiVaultTranscriptLine = {
  text: string
  byteOffset: number
  lineNumber: number
}

// Why: readline strips CR, so `${line}\n` under-counts CRLF by one byte per line.
export async function* iterateAiVaultTranscriptLines(
  filePath: string
): AsyncGenerator<AiVaultTranscriptLine> {
  const buffer = await readFile(filePath)
  let start = 0
  let lineNumber = 0
  for (let index = 0; index < buffer.length; index += 1) {
    const code = buffer[index]
    if (code !== 0x0a && code !== 0x0d) {
      continue
    }
    const terminator = code === 0x0d && buffer[index + 1] === 0x0a ? 2 : 1
    lineNumber += 1
    yield {
      text: buffer.subarray(start, index).toString('utf8'),
      byteOffset: start,
      lineNumber
    }
    index += terminator - 1
    start = index + 1
  }
  if (start < buffer.length) {
    lineNumber += 1
    yield {
      text: buffer.subarray(start).toString('utf8'),
      byteOffset: start,
      lineNumber
    }
  }
}
