/**
 * Turns file bytes into editor text and back without changing anything the user did not edit.
 *
 * The editor only knows "\n", so the original line ending and byte order mark are
 * recorded when a file is read and put back when it is written.
 */

export type LineEnding = 'lf' | 'crlf' | 'cr'

export interface TextFormat {
  /** Line ending used when saving. For a mixed file this is the most common one. */
  lineEnding: LineEnding
  /** The file used more than one kind of line ending. */
  mixedLineEndings: boolean
  /** The file starts with a UTF-8 byte order mark. */
  byteOrderMark: boolean
}

export interface DecodedText {
  /** Text with every line ending as "\n". */
  text: string
  format: TextFormat
}

export class NotTextError extends Error {
  override name = 'NotTextError'
}

const LINE_BREAKS: Record<LineEnding, string> = { lf: '\n', crlf: '\r\n', cr: '\r' }
const BYTE_ORDER_MARK = '\uFEFF'

export function defaultFormat(platform: string): TextFormat {
  return { lineEnding: platform === 'win32' ? 'crlf' : 'lf', mixedLineEndings: false, byteOrderMark: false }
}

export function decodeText(bytes: Uint8Array, fallback: LineEnding = 'lf'): DecodedText {
  let raw: string
  try {
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    throw new NotTextError('This file is not UTF-8 text.')
  }

  const byteOrderMark = raw.startsWith(BYTE_ORDER_MARK)
  if (byteOrderMark) raw = raw.slice(1)

  const counts: Record<LineEnding, number> = { lf: 0, crlf: 0, cr: 0 }
  const text = raw.replace(/\r\n|\r|\n/g, (match) => {
    counts[match === '\r\n' ? 'crlf' : match === '\n' ? 'lf' : 'cr']++
    return '\n'
  })

  const used = (Object.keys(counts) as LineEnding[]).filter((kind) => counts[kind] > 0)
  used.sort((a, b) => counts[b] - counts[a])
  return {
    text,
    format: { lineEnding: used[0] ?? fallback, mixedLineEndings: used.length > 1, byteOrderMark },
  }
}

/** `text` must use "\n", as the editor and `decodeText` do. */
export function encodeText(text: string, format: TextFormat): Uint8Array {
  const body = format.lineEnding === 'lf' ? text : text.replaceAll('\n', LINE_BREAKS[format.lineEnding])
  return new TextEncoder().encode(format.byteOrderMark ? BYTE_ORDER_MARK + body : body)
}
