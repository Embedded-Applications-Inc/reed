# Reed

A small desktop Markdown editor in the style of Typora. It is being built in steps; see [BUILD-PLAN.md](BUILD-PLAN.md).

**Now:** open, edit and save Markdown as plain text. Rendering in place, math and Mermaid come next.

## Running

You need Node 22.12 or later.

```bash
npm install      # also downloads Electron, 100 MB or more
npm start        # build and run
npm run dev      # run, and reload the page as you change it
```

To open a file from the command line: `npm start -- -- path/to/file.md`

## Checking

```bash
npm run typecheck
npm test           # quick tests of file handling
npm run test:app   # builds Reed and drives the real app; windows appear briefly
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/editor` | The Markdown editor. No Electron code, so a web app can use it too |
| `src/ui` | The page around the editor |
| `src/shared` | Line endings and text encoding, and `fileHost.ts`, the one interface between the page and whatever provides files |
| `src/desktop` | The Electron part: windows, menus, files, recovery |
| `test/samples` | Files whose exact bytes matter; git leaves their line endings alone |

## How files are treated

- Line endings and the byte order mark are put back as they were. A file you have not edited is never rewritten.
- A file that mixes line endings is saved with its most common one, after a notice.
- Files that are not UTF-8 are refused instead of being damaged.
- Unsaved text is copied to Reed's settings folder (`%APPDATA%\Reed\recovery` on Windows) about once a second while you type, and comes back after a crash. The copy is deleted when you save or discard.
