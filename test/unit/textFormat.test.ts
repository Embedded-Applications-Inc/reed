import { describe, expect, it } from 'vitest'
import { decodeText, defaultFormat, encodeText, NotTextError } from '../../src/shared/textFormat.ts'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const text = (data: Uint8Array): string => new TextDecoder('utf-8', { ignoreBOM: true }).decode(data)

describe('text format', () => {
  it.each([
    ['empty', ''],
    ['Unix', '# One\n\ntwo\n'],
    ['Windows', '# One\r\n\r\ntwo\r\n'],
    ['old Mac', '# One\r\rtwo\r'],
    ['no final newline', '# One\r\ntwo'],
    ['one line', 'just one line'],
    ['byte order mark', '\uFEFF# One\r\ntwo\r\n'],
    ['only a byte order mark', '\uFEFF'],
    ['a second byte order mark in the text', '\uFEFF\uFEFFtext\n'],
    ['accents, emoji and other scripts', 'café naïve Ω 漢字 👩‍💻 e\u0301\r\n'],
    ['unusual separators and control characters', 'a\u2028b\u2029c\u0085d\u0000e\tf\n'],
    ['trailing spaces and blank lines', 'a  \n\n\n   \n'],
  ])('gives back identical bytes: %s', (_name, original) => {
    const decoded = decodeText(bytes(original))
    expect(decoded.format.mixedLineEndings).toBe(false)
    expect(decoded.text).not.toContain('\r')
    expect(encodeText(decoded.text, decoded.format)).toEqual(bytes(original))
  })

  it('keeps Windows line endings for new lines', () => {
    const { text: original, format } = decodeText(bytes('a\r\nb\r\n'))
    expect(text(encodeText(`${original}c\n`, format))).toBe('a\r\nb\r\nc\r\n')
  })

  it('reports mixed line endings and uses the most common one', () => {
    const { text: original, format } = decodeText(bytes('a\r\nb\nc\r\n'))
    expect(format).toMatchObject({ mixedLineEndings: true, lineEnding: 'crlf' })
    expect(text(encodeText(original, format))).toBe('a\r\nb\r\nc\r\n')
  })

  it('refuses files that are not UTF-8 instead of damaging them', () => {
    expect(() => decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toThrow(NotTextError)
    expect(() => decodeText(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).toThrow(NotTextError)
  })

  it('uses the usual line ending of the system for new files', () => {
    expect(defaultFormat('win32').lineEnding).toBe('crlf')
    expect(defaultFormat('darwin').lineEnding).toBe('lf')
  })
})
