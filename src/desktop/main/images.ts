import { readFile, stat } from 'node:fs/promises'
import { protocol } from 'electron'
import { MAX_FILE_BYTES } from './files.ts'
import { imageType, localPath } from './localLinks.ts'

export const IMAGE_SCHEME = 'reed-image'
/** Where the hidden window that makes PDFs loads its page from. */
export const PRINT_SCHEME = 'reed-print'

/** Must run before the app is ready. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([IMAGE_SCHEME, PRINT_SCHEME].map((scheme) => ({ scheme, privileges: { standard: true, secure: true } })))
}

/** Reads the image at an encoded address in a document, or returns null if there is none that may be shown. */
export async function readImage(address: string, documentPath: string | null): Promise<{ type: string; bytes: Uint8Array<ArrayBuffer> } | null> {
  try {
    const path = localPath(decodeURIComponent(address), documentPath)
    const type = path && imageType(path)
    if (!path || !type || (await stat(path)).size > MAX_FILE_BYTES) return null
    return { type, bytes: new Uint8Array(await readFile(path)) }
  } catch {
    return null
  }
}

/** Serves `reed-image://<window token>/<encoded address>` from the folder of that window's document. Images only. */
export function serveImages(find: (token: string) => { path: string | null } | undefined): void {
  protocol.handle(IMAGE_SCHEME, async (request) => {
    const missing = new Response(null, { status: 404 })
    const url = new URL(request.url)
    const document = find(url.hostname)
    const image = document && (await readImage(url.pathname.slice(1), document.path))
    if (!image) return missing
    const headers = { 'content-type': image.type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }
    return new Response(image.bytes, { headers })
  })
}
