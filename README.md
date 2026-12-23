# Reed

A small desktop Markdown editor in the style of Typora. It is being built in steps; see [BUILD-PLAN.md](BUILD-PLAN.md).

**Now:** Markdown, tables, math and Mermaid diagrams render as you type, and the source appears where the cursor is. There is an outline, find and replace, a source view and a theme setting. Export and an installer come next.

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
| `Ctrl+F`, `Ctrl+H` | Find, find and replace |
| `F3`, `Shift+F3` | Next match, previous match |
| `Ctrl+Shift+O` | Show or hide the outline |
| `Ctrl+/` | Switch between the rendered text and its source |
| `Ctrl+T` | Insert a table |
| `Tab`, `Shift+Tab` in a table | Next cell, previous cell; `Tab` in the last cell adds a row |
| `Tab`, `Shift+Tab` in a list | Move an item in or out |
| `Enter` on an empty list item | Move out one level, then leave the list |
| `Enter` after an opening `$$` or code fence | Add the closing one |
| `Ctrl+click` on a link | Open it, also in a table or diagram |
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

## Math and diagrams

- Math is `$x^2$` in a line, or `$$` at the start and end of its own lines. Amounts such as `$5 and $6` stay as text.
- A diagram is a code block marked `mermaid`. It is redrawn when you pause, and the last good picture stays, faded, while the source has a mistake.
- Both work offline. [test/samples/math-and-diagrams.md](test/samples/math-and-diagrams.md) shows every kind.

## Tables, HTML and settings

- Click a table cell to edit its source. **Format > Tidy Table** lines up the columns in the source; nothing else ever changes their spacing.
- Reed shows common HTML such as `<kbd>`, `<br>`, `<details>` and centred paragraphs. HTML with scripts, frames, forms or styles, or with a missing end tag, stays as text.
- Settings between `---` lines at the start of a file show as plain text.
- **View > Theme** follows the system, or is always light or dark. It holds for every window.
- [test/samples/tables-and-html.md](test/samples/tables-and-html.md) shows every kind.

## Links and images

- Images, also those in diagrams, load from the document's folder or over `https`. An online image tells its server that the document was opened, as in most Markdown editors.
- Files on other computers (`\\server\share`) are refused unless the document is there too, because just reading one can send your Windows sign-in details to that computer.
- A link never runs a program. Markdown files open in Reed, web links open in the browser, and other files are shown in their folder.

## How files are treated

- Line endings and the byte order mark are put back as they were. A file you have not edited is never rewritten.
- A file that mixes line endings is saved with its most common one, after a notice.
- Files that are not UTF-8 are refused instead of being damaged.
- Unsaved text is copied to Reed's settings folder (`%APPDATA%\Reed\recovery` on Windows) about once a second while you type, and comes back after a crash. The copy is deleted when you save or discard.
