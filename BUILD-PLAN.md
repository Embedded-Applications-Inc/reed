# Reed: build plan

The working detail behind [PLAN.md](PLAN.md). Tick items off as they land.

## Decisions

| Topic | Decision |
| --- | --- |
| Platforms | Windows, macOS and Linux with Electron. A web app for phones comes later and uses the same editor, so `src/editor` has no Electron code |
| Language and shell | TypeScript, Electron |
| User interface | Plain TypeScript and CSS, no framework. Version 1 has one editor, an outline and a status bar |
| Windows | One document per window. Opening a file that is already open brings its window forward |
| Saving | Manual save, plus a recovery copy kept outside the document so a crash does not lose work |
| Dollar signs | `$` starts math only when no space follows it, and ends math only when no space comes before it and no digit follows it. `$5 and $6` stays as text |

## What a quick trial showed

I tried the editor and math libraries in a scratch folder before writing this:

- **Line endings need our own handling.** CodeMirror turns every line ending into `\n`, so saving its text directly would rewrite Windows files. Reed records the ending on open and restores it on save.
- **Math fits into the Markdown parser.** A small extension of about 20 lines picked out `$...$` and `$$...$$` correctly, including inside table cells, and left `_` and `*` within math alone.
- **Tables, task boxes and Mermaid blocks** are already recognised by the parser.
- **Bad math is safe.** KaTeX returns an error marker instead of failing.
- **Large files are workable.** A 0.85 MB document parsed in 0.44 seconds, and the editor can parse in the background.
- **Mermaid is 2.7 MB** as a single file, so it loads only when needed, one kind of diagram at a time.

## Step 1: shell and files

- [x] Create the project with electron-vite, TypeScript in strict mode, Vitest and a git repository
- [x] Open one window with a CodeMirror editor in plain Markdown mode
- [x] Put all file operations behind one small interface, so the web app can supply its own version later
- [x] Lock down the page: no direct disk access, only named operations such as open and save
- [x] Menus and keys: `Ctrl+N`, `Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+S`
- [x] Open by drag and drop, from the recent list, and from the command line
- [x] Record and restore line endings, the byte order mark, and whether the file ends with a newline
- [x] Save through a temporary file and then swap it in, so a crash cannot leave half a file
- [x] Ask before closing with unsaved changes, and before overwriting a file that changed on disk
- [x] Remember window size and position

**Mixed line endings:** if a file mixes both kinds, Reed says so and saves with the more common one. It never rewrites a file you have not edited.

**Check:** tests open and save sample files (Windows, Unix, with a byte order mark, no final newline, accented text) and compare the bytes.

**Built 22 December 2026.** The tests cover the check above and drive the real app on Windows. Not tried yet: macOS, Linux, and dragging a file in by hand (the tests simulate it).

## Step 2: in-place rendering

Do this in order, since each item builds on the one before:

- [x] The reveal rule:
  - bold, links, code and other parts of a line show their source when the cursor, or either end of a selection, touches them
  - markers at the start of a line (`#`, `-`, `>`) show only when the cursor moves into them, with Left or Home from the start of the text
  - nothing changes while the mouse button is down, so a drag selects what the pointer is on
- [x] Bold, italic, strikethrough, inline code
- [x] Headings, quotes, rules
- [x] Links: `Ctrl+click` opens them in the browser
- [x] Lists and clickable task boxes; Enter continues a list, Tab indents it
- [x] Images, including relative paths, with a placeholder when missing
- [x] Code blocks with syntax highlighting
- [x] Formatting keys: `Ctrl+B`, `Ctrl+I`, `Ctrl+K`, `Ctrl+1` to `Ctrl+6`

**Check:** tests cover the reveal rule, and that arrow keys, selection, copy and undo act on the real text. Then you use it for a day of real notes before step 3. Also open the editor in a phone browser, as the first trial of the web app.

**Decision point:** if in-place editing still feels wrong after a few rounds, the fallback is source and preview side by side, which reuses everything else.

**Built 22 December 2026.** Tests cover the check above, including that no line changes height as the cursor passes through a document.

Still to do by hand before step 3:

- [ ] Use it for a day of real notes
- [ ] Try typing on a phone: run `npm run phone` and open the "Network" address it prints

## Step 3: math and Mermaid

- [x] Add the math rules above to the parser
- [x] Render inline and block math with KaTeX, with its fonts bundled so it works offline
- [x] Load Mermaid the first time a diagram appears
- [x] Redraw a diagram after a short pause in typing, and reuse unchanged ones
- [x] Keep the last good diagram, with the error under it, while the source is invalid
- [x] Follow the light or dark theme

**Check:** a sample document with every kind of math and the common diagram types, plus broken examples of each.

**Built 23 December 2026.** `test/samples/math-and-diagrams.md` is the sample document. What was settled on the way:

- Block math has `$$` at the start and end of lines. If it is not closed on its first line, the next line must have text. Otherwise typing `$$` would briefly turn everything below it into math.
- `Enter` after an opening `$$` or code fence adds the closing one.
- A `math` code block works as well, as on GitHub.
- Mermaid is version 13. Its automatic theme keeps some light boxes on a dark page (seen in 13.0.0), so Reed draws a diagram for the theme in use and again when the theme changes.
- Mermaid 13 does not draw math or HTML inside diagram labels without add-ons. `<br>` works.

## Step 4: tables and everyday features

- [x] Rendered tables, with formatting and math inside cells; click to edit the source
- [x] Insert a table, and tidy a table's column spacing on request
- [x] Outline panel that follows the cursor
- [x] Find and replace, including text inside rendered parts
- [x] Source mode (`Ctrl+/`), keeping the cursor in place
- [x] Light, dark and system themes; word count in the status bar
- [x] Clean up HTML before showing it
- [x] Show the settings block some files start with (between `---` lines) as plain text

**Check:** this file and PLAN.md read properly in Reed, and typing in a 1 MB document has no visible lag.

**Built 23 December 2026.** `test/samples/tables-and-html.md` is the sample document. What was settled on the way:

- A click in a drawn table puts the cursor at that place in its source. While the source shows, the drawn table does not, because the source can be read by itself.
- `Tab` moves between cells and adds a row after the last one. Tidying never happens by itself, so it does not add changes to git diffs.
- HTML is shown only if all of it is on a short list of allowed elements and every element is closed. DOMPurify cleans it before it reaches the page. Images and links follow the same rules as those in Markdown.
- Search works on the Markdown text. Going to a match inside something drawn shows its source.
- In a 1 MB file with thousands of tables, a key press takes 13 ms (median) and 20 ms at worst. With the outline open there is a pause of about 65 ms after you stop typing.
- If an address is defined elsewhere, as in `[name]: address`, a table that uses it shows a change to it only after the table is drawn again.

## Step 5: export and packaging

- [x] Export to a single HTML file, with math and diagrams included
- [x] Export to PDF, avoiding page breaks inside diagrams and tables
- [x] App icon
- [x] Windows installer and portable zip, with Reed offered as an app for `.md` files
- [ ] Linux and macOS packages, each built on its own system. The scripts are written but not run there yet
- [x] A `.release.json`, so Reed can be released with Sprig's Build button

**Check:** install on a clean Windows PC with the network off, open a file by double-click, and export it.

**Built 23 December 2026.** What was settled on the way:

- Export uses the editor's own parser, so a document reads the same in both. Line breaks are kept as they look in Reed.
- An exported page allows no scripts, and shows only its own images and those from the web. The hidden window that prints PDFs cannot run scripts either.
- PDF speed is Chromium's: about 2 seconds for 100 pages and 15 for 400, on this PC.
- Packing follows Sprig: one script, and Inno Setup for the installer. It works in the temporary folder, because Typora opens and locks an app's files if it has their folder open.
- Windows does not let an installer choose what opens `.md` files. It offers Reed, and you pick it once.
- `node scripts/package.mjs --for-tests` makes a packed Reed that the app tests can drive.

Still to do by hand:

- [ ] Install on a PC that never had Reed, and choose it for `.md` files
- [ ] Build and try the Linux package on Linux, and the macOS one on a Mac

## Open questions

These are tracked in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md), including what the phone version should do. None of them block step 1.
