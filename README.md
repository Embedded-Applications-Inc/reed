# Reed

A small desktop Markdown editor in the style of Typora. It is being built in steps; see [BUILD-PLAN.md](BUILD-PLAN.md).

**Now:** Markdown renders as you type, and its source appears where the cursor is. Math and Mermaid come next. Tables still show as text.

## Running

You need Node 22.12 or later.

```bash
npm install      # also downloads Electron, 100 MB or more
npm start        # build and run
npm run dev      # run, and reload the page as you change it
```

To open a file from the command line: `npm start -- -- path/to/file.md`

## Keys

| Key | Action |
| --- | --- |
| `Ctrl+N`, `Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+S` | New, open, save, save as |
| `Ctrl+B`, `Ctrl+I`, `Ctrl+K` | Bold, italic, link |
| `Ctrl+1` to `Ctrl+6` | Heading level; press again for plain text |
| `Tab`, `Shift+Tab` in a list | Move an item in or out |
| `Enter` on an empty list item | Move out one level, then leave the list |
| `Ctrl+click` on a link | Open it |
| `Left` or `Home` at the start of a line's text | Show the marker in front (`#`, `-`, `>`) |

## Trying it on a phone

```bash
npm run phone
```

Open the "Network" address it prints on a phone on the same Wi-Fi. This shows a practice document only; it cannot open your files. Anyone on the network can open the page while it runs. Press `Ctrl+C` to stop.

## Checking

```bash
npm run typecheck
npm test           # quick tests of files, rendering rules and editing keys
npm run test:app   # builds Reed and drives the real app; windows appear briefly
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/editor` | The Markdown editor. No Electron code, so a web app can use it too |
| `src/ui` | The page around the editor |
| `src/shared` | Line endings and text encoding, and `fileHost.ts`, the one interface between the page and whatever provides files |
| `src/web` | A stand-in for files, for the phone trial |
| `src/desktop` | The Electron part: windows, menus, files, recovery |
| `test/samples` | Files whose exact bytes matter; git leaves their line endings alone |

## Links and images

- Images load from the document's folder or over `https`. An online image tells its server that the document was opened, as in most Markdown editors.
- Files on other computers (`\\server\share`) are refused unless the document is there too, because just reading one can send your Windows sign-in details to that computer.
- A link never runs a program. Markdown files open in Reed, web links open in the browser, and other files are shown in their folder.

## How files are treated

- Line endings and the byte order mark are put back as they were. A file you have not edited is never rewritten.
- A file that mixes line endings is saved with its most common one, after a notice.
- Files that are not UTF-8 are refused instead of being damaged.
- Unsaved text is copied to Reed's settings folder (`%APPDATA%\Reed\recovery` on Windows) about once a second while you type, and comes back after a crash. The copy is deleted when you save or discard.
