import { fileURLToPath } from 'node:url'
import { posix, win32 } from 'node:path'

const IMAGE_TYPES: Record<string, string> = {
  '.apng': 'image/apng',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

export type LinkAction = { open: 'web'; url: string } | { open: 'document'; path: string } | { open: 'folder'; path: string } | null

/**
 * The file that an address in a document names, or null if there is none that is safe to touch.
 *
 * Paths on another computer are refused unless the document itself is there: merely reading one makes
 * Windows send that computer the user's sign-in details, and a document may come from anywhere.
 */
export function localPath(source: string, documentPath: string | null, platform: string = process.platform): string | null {
  const windows = platform === 'win32'
  const { dirname, isAbsolute, parse, resolve } = windows ? win32 : posix
  let name: string
  try {
    if (/^file:/i.test(source)) name = fileURLToPath(source, { windows })
    else name = decodeURIComponent(source.replace(/[?#].*$/, ''))
  } catch {
    return null
  }
  if (name === '' || name.includes('\0')) return null
  if (documentPath === null && !isAbsolute(name)) return null
  const path = documentPath === null ? resolve(name) : resolve(dirname(documentPath), name)
  if (windows) {
    const { root } = parse(path)
    const sameRoot = documentPath !== null && root.toLowerCase() === parse(documentPath).root.toLowerCase()
    if (!/^[a-z]:\\$/i.test(root) && !sameRoot) return null
  }
  return path
}

export function imageType(path: string): string | null {
  return IMAGE_TYPES[win32.extname(path).toLowerCase()] ?? null
}

/** What following a link does. Nothing is ever run: other files are only shown in their folder. */
export function linkAction(target: string, documentPath: string | null, platform: string = process.platform): LinkAction {
  if (/^(https?|mailto):/i.test(target)) {
    try {
      return { open: 'web', url: new URL(target).href }
    } catch {
      return null
    }
  }
  if (/^[a-z][a-z\d+.-]+:/i.test(target) && !/^file:/i.test(target)) return null
  const path = localPath(target, documentPath, platform)
  if (path === null) return null
  return { open: /\.(md|markdown|mdown|mkd|txt)$/i.test(path) ? 'document' : 'folder', path }
}
