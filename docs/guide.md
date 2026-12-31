# Reed guide

What Reed does in detail, and how to build and release it. For a short introduction see the [README](../README.md). How it was built is in the [build plan](planning/BUILD-PLAN.md).

## Installing

Download the file for your system from [Releases](https://github.com/Embedded-Applications-Inc/reed/releases), or make it with `npm run package`, which puts it in `dist`:

| System | File | How to install |
| --- | --- | --- |
| Windows | `reed-<version>-windows-x64-setup.exe` | Run it. It installs for you alone or for all users |
| Windows | `reed-<version>-windows-x64.zip` | Unzip anywhere and run `Reed.exe` |
| Linux | None | Run the command below. It downloads the right package, checks it and installs it |
| Linux (Debian, Ubuntu) | `reed-<version>-linux-x64.deb` | `sudo apt install ./reed-<version>-linux-x64.deb`. It installs for all users and lets Reed use its sandbox on recent Ubuntu |
| Linux | `reed-<version>-linux-x64.tar.gz` | Extract it and run `install.sh`. It installs for you alone, and needs `sudo` only to allow Reed's sandbox on recent Ubuntu |
| macOS | `reed-<version>-macos-arm64.zip` | Unzip and move `Reed.app` to Applications |

On Linux, this installs the latest version, or updates it:

```bash
wget -qO- https://raw.githubusercontent.com/Embedded-Applications-Inc/reed/main/install-linux.sh | bash
```

On Debian, Ubuntu and systems based on them it uses the `.deb` package, and elsewhere the tarball. You can read [the script](../install-linux.sh) first.

- **"Potentially unsafe" on Ubuntu:** its app installer says this about any package from outside its own store. The command above avoids it.
- **Removing it on Linux:** `sudo apt remove reed`, or `uninstall.sh` from the tarball.
- **Not signed:** Windows may warn about an unknown publisher. Choose **More info**, then **Run anyway**.
- **Opening `.md` files with a double-click:** right-click one, choose **Open with > Choose another app**, pick Reed and choose **Always**. Windows leaves this choice to you.
- **Settings** stay in `%APPDATA%\Reed`, also after an update or removal.

## Running from the source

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
| `Ctrl+P` | Print |
| `F5` | Show the file as it is on disk |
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
| `Ctrl+Shift+click` on a link to a file | Open it in the same window if links open in a new one, or the other way round |
| `Alt+Left`, `Alt+Right` | Back and forward through the files you followed links to. The side buttons of a mouse do the same |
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

To run the app tests on the packed program, make one with `node scripts/package.mjs --for-tests` and set `REED_APP` to the path it prints before `npx vitest run --project app`.

## Releasing

Push a version tag such as `v1.0.3` to GitHub. The [Release packages](../.github/workflows/release.yml) workflow then tests Reed on Linux and Windows, builds both systems' packages, checks that they install and start, and attaches them to that tag's release. If there is no release yet, it makes a draft with the tag's message as the notes. Check it and publish it.

- To build an existing tag again, or for one system only, use **Actions > Release packages > Run workflow**.
- Pushing a branch runs the same tests and builds, without a release.

To build on your own computer, run `npm run package`, or use Sprig's Build button, which reads `.release.json`. The Windows installer needs Inno Setup: `winget install JRSoftware.InnoSetup`. The version is that of the last release tag, and each system's package is built on that system.

The licenses of the libraries built into Reed are collected during the build, and are in `resources/third-party-licenses.md` in the installed app.

After changing the drawing in `assets/icon/reed.svg`, `npm run icons` makes the icon files again.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/editor` | The Markdown editor. No Electron code, so a web app can use it too |
| `src/ui` | The page around the editor |
| `src/shared` | Line endings and text encoding, and `fileHost.ts`, the one interface between the page and whatever provides files |
| `src/web` | A stand-in for files, for the phone trial |
| `src/desktop` | The Electron part: windows, menus, files, recovery |
| `scripts` | Packaging, the Windows installer, and the icon files |
| `test/samples` | Files whose exact bytes matter; git leaves their line endings alone |

## Math and diagrams

- Math is `$x^2$` in a line, or `$$` at the start and end of its own lines. Amounts such as `$5 and $6` stay as text.
- A diagram is a code block marked `mermaid`. It is redrawn when you pause, and the last good picture stays, faded, while the source has a mistake.
- Both work offline. [test/samples/math-and-diagrams.md](../test/samples/math-and-diagrams.md) shows every kind.

## Exporting and printing

**File > Print** opens the system's print window. The paper looks like the PDF, on the paper size of the printer.

**File > Export** makes a PDF or a web page from what is in the window, saved or not.

- The web page is one file with its images, formulas and diagrams inside. Images from the web stay on the web.
- Both are always light, also when Reed is dark.
- A PDF uses Letter paper in the countries that do, and A4 elsewhere. Folded sections are open in it.
- A formula or diagram with a mistake is exported as its source, and Reed says so.
- Single line breaks are kept, as you see them in Reed.

## Tables, HTML and settings

- Click a table cell to edit its source. **Format > Tidy Table** lines up the columns in the source; nothing else ever changes their spacing.
- Reed shows common HTML such as `<kbd>`, `<br>`, `<details>` and centred paragraphs. HTML with scripts, frames, forms or styles, or with a missing end tag, stays as text.
- Settings between `---` lines at the start of a file show as plain text.
- **View > Theme** follows the system, or is always light or dark. It holds for every window.
- [test/samples/tables-and-html.md](../test/samples/tables-and-html.md) shows every kind.

## Links and images

- **View > Open Links In** chooses whether a linked Markdown file opens in a new window or in the same one. It holds for every window.
- In the same window, a bar at the top lists the files you came through. Click one to return to where you were in it. If you have unsaved changes, Reed asks about them first.
- A file that is already open in another window is shown there.
- Images, also those in diagrams, load from the document's folder or over `https`. An online image tells its server that the document was opened, as in most Markdown editors.
- Files on other computers (`\\server\share`) are refused unless the document is there too, because just reading one can send your Windows sign-in details to that computer.
- A link never runs a program. Markdown files open in Reed, web links open in the browser, and other files are shown in their folder.

## How files are treated

- When another program changes an open file, Reed shows the new text within about a second and stays where you were. Undo brings the old text back.
- If you have unsaved changes, Reed keeps them and says so. **File > Reload from Disk** shows the new version instead, and saving asks before it replaces that version.
- If the file is deleted, its text stays in the window.
- Line endings and the byte order mark are put back as they were. A file you have not edited is never rewritten.
- A file that mixes line endings is saved with its most common one, after a notice.
- Files that are not UTF-8 are refused instead of being damaged.
- Unsaved text is copied to Reed's settings folder (`%APPDATA%\Reed\recovery` on Windows) about once a second while you type, and comes back after a crash. The copy is deleted when you save or discard.
