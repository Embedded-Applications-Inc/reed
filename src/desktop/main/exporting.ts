import { randomUUID } from 'node:crypto'
import { app, BrowserWindow, session, type WebContents } from 'electron'
import { IMAGE_SCHEME, PRINT_SCHEME, readImage } from './images.ts'

/** How long a PDF or printout waits for images from the web. */
const LOAD_TIME = 20_000
const LETTER_COUNTRIES = new Set(['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'VE', 'CR', 'GT', 'PA', 'DO', 'PR', 'SV', 'NI'])

/** Puts the document's own images into an exported page, and counts those that are not there. */
export async function embedImages(html: string, documentPath: string | null): Promise<{ html: string; missing: number }> {
  const attribute = new RegExp(` (?:src|href)="${IMAGE_SCHEME}://[^/"]*/([^"]*)"`, 'g')
  const embedded = new Map<string, string | null>()
  for (const [, address] of html.matchAll(attribute)) {
    if (address === undefined || embedded.has(address)) continue
    const image = await readImage(address, documentPath)
    embedded.set(address, image && `data:${image.type};base64,${Buffer.from(image.bytes).toString('base64')}`)
  }
  const result = html.replace(attribute, (found, address: string) => {
    const data = embedded.get(address)
    // Without an address, the browser shows the description of the image.
    return data ? `${found.slice(0, found.indexOf('"'))}"${data}"` : ''
  })
  return { html: result, missing: [...embedded.values()].filter((data) => data === null).length }
}

/** Pages being printed, by the made-up host name they are loaded from. */
const printing = new Map<string, string>()

export function toPdf(html: string): Promise<Uint8Array> {
  return withPage(html, (page) =>
    page.printToPDF({
      pageSize: LETTER_COUNTRIES.has(app.getLocaleCountryCode()) ? 'Letter' : 'A4',
      preferCSSPageSize: true,
      printBackground: true,
      generateTaggedPDF: true,
      generateDocumentOutline: true,
    }),
  )
}

/** Prints an exported page through the system's print window. False if the user cancelled. */
export function toPrinter(html: string): Promise<boolean> {
  return withPage(
    html,
    (page) =>
      new Promise((resolve, reject) => {
        page.print({ printBackground: true, usePrinterDefaultPageSize: true }, (printed, reason) => {
          if (printed || /cancell?ed/i.test(reason)) resolve(printed)
          else reject(new Error(reason))
        })
      }),
  )
}

/** Loads an exported page in a hidden window that cannot run scripts. */
async function withPage<Result>(html: string, use: (page: WebContents) => Promise<Result>): Promise<Result> {
  // Kept apart from the windows with documents, and in memory only.
  const apart = session.fromPartition('reed-print')
  if (!apart.protocol.isProtocolHandled(PRINT_SCHEME)) {
    apart.setPermissionRequestHandler((_contents, _permission, decide) => decide(false))
    apart.setPermissionCheckHandler(() => false)
    apart.protocol.handle(PRINT_SCHEME, (request) => {
      const page = printing.get(new URL(request.url).hostname)
      return new Response(page ?? null, { status: page === undefined ? 404 : 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
    })
  }
  const name = randomUUID()
  printing.set(name, html)
  const window = new BrowserWindow({
    show: false,
    webPreferences: { session: apart, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false },
  })
  try {
    let timer: NodeJS.Timeout | undefined
    const timeUp = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, LOAD_TIME)
    })
    // Loading ends when every image has arrived or failed.
    await Promise.race([window.loadURL(`${PRINT_SCHEME}://${name}/`), timeUp]).finally(() => clearTimeout(timer))
    return await use(window.webContents)
  } finally {
    printing.delete(name)
    window.destroy()
  }
}
