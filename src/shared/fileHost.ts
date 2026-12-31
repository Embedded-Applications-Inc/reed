/**
 * The one interface between Reed's page and whatever provides files.
 *
 * The desktop app implements it through Electron. A web app can supply its own version,
 * so nothing in `src/editor` or `src/ui` may assume Electron.
 */
import type { EditorCommand } from '../editor/editor.ts'
import type { TextFormat } from './textFormat.ts'

export interface LoadedDocument {
  name: string
  text: string
  /** Text as it is on disk. Differs from `text` when unsaved work was recovered. */
  savedText: string
  format: TextFormat
  /** `text` came from a recovery copy. */
  recovered: boolean
  /** Goes before an image's encoded address to load a file next to the document. */
  imageBase: string
  /** Where to open the document, or null for its start. */
  place: Place | null
  /** The document that is already shown, after its file changed. The page stays where it is. */
  reloaded: boolean
  trail: TrailView
}

/** Where the reader is in a document, as positions in its text. */
export interface Place {
  cursor: number
  /** The first line in sight. */
  top: number
}

/** The documents this window went through by following links, the current one among them. */
export interface TrailView {
  names: string[]
  current: number
}

export type SaveResult =
  | { status: 'saved'; name: string; format: TextFormat; imageBase: string }
  | { status: 'cancelled' }
  | { status: 'failed' }

/** Formats that a document can be exported to. */
export type ExportKind = 'html' | 'pdf'

export type ExportResult =
  /** `missing` is how many images next to the document could not be found. */
  { status: 'saved'; name: string; missing: number } | { status: 'cancelled' } | { status: 'failed' }

export type PrintResult = { status: 'printed'; missing: number } | { status: 'cancelled' } | { status: 'failed' }

export type HostCommand =
  | 'save'
  | 'saveAs'
  | 'saveAndClose'
  | 'saveAndLeave'
  | 'exportHtml'
  | 'exportPdf'
  | 'print'
  | 'outline'
  | 'back'
  | 'forward'
  | EditorCommand

export interface FileHost {
  /** The document this window should show. */
  load(): Promise<LoadedDocument>
  /** Called when the host replaces this window's document. */
  onDocument(listener: (document: LoadedDocument) => void): void
  /** Called for menu items that the page carries out. */
  onCommand(listener: (command: HostCommand) => void): void
  /** Called when another program changed the file while this window has unsaved changes. */
  onConflict(listener: () => void): void
  /** Saves to the current file, asking for a name if there is none. Failures are shown to the user by the host. */
  save(text: string): Promise<SaveResult>
  /** Saves under a name the user chooses. */
  saveAs(text: string): Promise<SaveResult>
  /** Writes an exported page to a file the user chooses. Failures are shown to the user by the host. */
  exportAs(kind: ExportKind, html: string): Promise<ExportResult>
  /** Prints an exported page through the system's print window. Failures are shown to the user by the host. */
  print(html: string): Promise<PrintResult>
  /** Opens files that were dropped on the window. */
  openDropped(files: File[]): void
  /**
   * Follows a link the user clicked: a web address, or a file next to the document.
   * `otherWindow` is for the opposite of the user's setting for linked files. `place` is where to come back to.
   */
  openLink(target: string, otherWindow: boolean, place: Place): void
  /** Shows a document from the trail, a number of steps back (negative) or forward. */
  go(steps: number, place: Place): void
  /** Answers `saveAndLeave`: whether the text was saved, so that another document can take its place. */
  leave(saved: boolean): void
  setDirty(dirty: boolean): void
  /** Keeps a copy of unsaved text, so a crash does not lose it. */
  keepRecoveryCopy(text: string): void
  /** Asks to close the window, prompting if there are unsaved changes. */
  close(): void
}
