# Reed

A small desktop Markdown editor in the style of Typora: you type Markdown and it renders in place, including math and Mermaid diagrams.

The step-by-step detail is in [BUILD-PLAN.md](BUILD-PLAN.md).

**Why "Reed":** the first pens were cut from reeds, it sounds like "read", and it is a short plant name that sits next to Sprig. A quick web search found no Markdown editor with this name; that is not a trademark check. Runners-up: **Sedge** (the plant family papyrus belongs to) and **Frond**.

## Recommendation

**Language: TypeScript. Desktop shell: Electron.**

Mermaid and KaTeX (math) are JavaScript libraries, so they run directly in the app. Electron also ships its own browser engine, so rendering is the same on Windows, macOS and Linux, and PDF export is built in.

| Option | Desktop | Mobile | Mermaid and math | Main cost |
| --- | --- | --- | --- | --- |
| **TypeScript + Electron** | Windows, macOS, Linux | No, but the editor code can be reused | Direct | Large install, roughly 100 MB or more |
| TypeScript + Tauri | Windows, macOS, Linux | Android, iOS | Direct | Needs Rust (not installed here); each OS uses its own web engine, so rendering can differ |
| Dart + Flutter (as Sprig) | Windows, macOS, Linux | Android, iOS | Mermaid needs an embedded web view | The in-place editor would have to be written mostly from scratch |

**Android and iOS:** Electron does not run on either, so phones get a web app later: the same editor running in the browser, which people can add to their home screen. To allow that, the editor lives in its own folder with no Electron code in it. The reasons, and what is still undecided, are in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## How it works

The Markdown text is always the real document. Reed only changes how it is displayed:

- Away from the cursor, `**bold**` shows as **bold**, and math and diagrams show as rendered output.
- Move the cursor into one and its source appears for editing.

This means opening and saving a file never reformats it, which keeps git diffs clean. The alternative, a rich-text editor such as Milkdown, gives easier table editing but rewrites the Markdown when it saves.

| Part | Library |
| --- | --- |
| Editor and in-place rendering | CodeMirror 6 with its Markdown parser |
| Math | KaTeX |
| Diagrams | Mermaid, loaded only when a document contains one |
| HTML clean-up | DOMPurify |
| HTML and PDF export | The same Markdown parser as the editor, plus Electron's print to PDF |
| Build, test, package | electron-vite, Vitest, @electron/packager and Inno Setup |

All are open source under permissive terms (MIT, or Apache 2.0 for DOMPurify). The installed Node 22.12 meets the minimum these tools ask for.

## Version 1

**Included**
- Headings, bold, italic, strikethrough, inline code, links, quotes, lists, task lists and rules, rendered in place
- Code blocks with syntax highlighting
- Images, including paths relative to the document
- Tables, shown rendered; click to edit the source
- Inline math `$...$` and block math `$$...$$`
- Mermaid code blocks, with the error shown in place if the diagram is invalid
- New, open, save, save as, recent files, drag and drop, and a warning before losing unsaved changes
- Outline panel, find and replace, word count
- Source mode toggle (`Ctrl+/`)
- Light and dark themes
- Export to HTML and PDF

**Left for later**
- Editing table cells directly in the rendered table
- Folder sidebar and tabs
- Pasting images into an assets folder
- Custom themes, Word export, spell-check settings
- A web app for phones

## Steps

Each step ends with something you can run.

1. **Shell and files.** Window, menus, open and save, plain Markdown editing. *Done when a file opened and saved unchanged is byte-for-byte identical, including Windows line endings.*
2. **In-place rendering.** Text styles, headings, lists, links, images, code blocks. *Done when syntax hides and reappears around the cursor without the text jumping.*
3. **Math and Mermaid.** *Done when both render, update after edits, and show errors without breaking the document.*
4. **Tables, outline, find, source mode, themes.** *Done when this plan reads properly in Reed.*
5. **Export and packaging.** HTML, PDF, Windows installer and portable zip, then macOS and Linux builds. *Done when it installs on a clean PC and opens `.md` files by double-click.*

## What it would take

- **Size:** roughly 3,000 to 5,000 lines of TypeScript, by estimate.
- **Time with Claude building it:** a few hours of working time in total, mostly building, testing and fixing rather than writing code. Your time goes on trying each step and saying what feels wrong.
- **Money:** nothing for the libraries. Signing the installers, which avoids security warnings when other people install it, needs paid certificates. For your own use you can skip it.

## Hard parts

- **Cursor behaviour (step 2).** Making hidden syntax feel natural with arrow keys, selection and undo is the bulk of the work and what makes Typora feel good. Expect a few rounds of adjustment.
- **Tables.** Typora edits cells directly. Version 1 does not, and this is the most noticeable gap.
- **Diagram speed.** Mermaid is large and can be slow, so diagrams redraw after a short pause in typing and unchanged ones are reused.
- **Untrusted files.** A Markdown file can contain HTML and scripts. Reed cleans the HTML, runs Mermaid in strict mode, and gives the page no direct access to the disk.

## Layout

```text
reed/
  src/editor/    CodeMirror setup, in-place rendering, math, Mermaid (no Electron code)
  src/ui/        outline, find, status bar, themes
  src/shared/    text encoding, and the interface for files
  src/desktop/   Electron window, menus, files, export
  test/          sample documents and tests
```
