import { readFile, stat } from 'node:fs/promises'
import { protocol } from 'electron'
import { MAX_FILE_BYTES } from './files.ts'
import { imageType, localPath } from './localLinks.ts'

export const IMAGE_SCHEME = 'reed-image'

/** Must run before the app is ready. */
export function registerImageScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true } }])
}

/** Serves `reed-image://<window token>/<encoded address>` from the folder of that window's document. Images only. */
export function serveImages(find: (token: string) => { path: string | null } | undefined): void {
  protocol.handle(IMAGE_SCHEME, async (request) => {
    const missing = new Response(null, { status: 404 })
    try {
      const url = new URL(request.url)
      const document = find(url.hostname)
      if (!document) return missing
      const path = localPath(decodeURIComponent(url.pathname.slice(1)), document.path)
      const type = path && imageType(path)
      if (!path || !type || (await stat(path)).size > MAX_FILE_BYTES) return missing
      const headers = { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }
      return new Response(new Uint8Array(await readFile(path)), { headers })
    } catch {
      return missing
    }
  })
}
