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

export type HostCommand = 'save' | 'saveAs' | 'saveAndClose' | 'exportHtml' | 'exportPdf' | 'outline' | EditorCommand

export interface FileHost {
  /** The document this window should show. */
  load(): Promise<LoadedDocument>
  /** Called when the host replaces this window's document. */
  onDocument(listener: (document: LoadedDocument) => void): void
  /** Called for menu items that the page carries out. */
  onCommand(listener: (command: HostCommand) => void): void
  /** Saves to the current file, asking for a name if there is none. Failures are shown to the user by the host. */
  save(text: string): Promise<SaveResult>
  /** Saves under a name the user chooses. */
  saveAs(text: string): Promise<SaveResult>
  /** Writes an exported page to a file the user chooses. Failures are shown to the user by the host. */
  exportAs(kind: ExportKind, html: string): Promise<ExportResult>
  /** Opens files that were dropped on the window. */
  openDropped(files: File[]): void
  /** Follows a link the user clicked: a web address, or a file next to the document. */
  openLink(target: string): void
  setDirty(dirty: boolean): void
  /** Keeps a copy of unsaved text, so a crash does not lose it. */
  keepRecoveryCopy(text: string): void
  /** Asks to close the window, prompting if there are unsaved changes. */
  close(): void
}
