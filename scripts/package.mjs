/*
 * Builds Reed for the system it runs on and packs it into dist/:
 *
 *   Windows  reed-<version>-windows-x64-setup.exe and reed-<version>-windows-x64.zip
 *   Linux    reed-<version>-linux-<x64|arm64>.tar.gz, with install.sh in it
 *            and reed-<version>-linux-<x64|arm64>.deb, when dpkg-deb is there
 *   macOS    reed-<version>-macos-<x64|arm64>.zip, with Reed.app in it
 *
 *   npm run package
 *
 * The Windows installer needs Inno Setup 6.3 or later: winget install JRSoftware.InnoSetup
 *
 * With --for-tests it only makes the app, and leaves in what the app tests need to drive it.
 * They use it when REED_APP names its program, which this prints.
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses'
import { packager } from '@electron/packager'

const root = join(import.meta.dirname, '..')
process.chdir(root)
const forTests = process.argv.includes('--for-tests')
const { platform } = process
const run = (program, args) => execFileSync(program, args, { stdio: 'inherit' })
const about = JSON.parse(readFileSync('package.json', 'utf8'))
const { version, build } = findVersion()
const system = { win32: 'windows', darwin: 'macos', linux: 'linux' }[platform]
if (!system) throw new Error(`Reed cannot be packed on ${platform}`)
// Windows on Arm runs the x64 version too.
const arch = platform === 'win32' ? 'x64' : process.arch
const name = `reed-${version}-${system}-${arch}`
console.log(`Version ${version}, build ${build}`)

// Fail before the slow work.
const innoSetup = platform === 'win32' && !forTests ? findInnoSetup() : null
const dpkgDeb = platform === 'linux' && !forTests && hasProgram('dpkg-deb')

run(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'build', '--logLevel', 'warn'])

// Not in dist/: other Electron apps that watch this folder, such as Typora, open the app's files and lock them.
const work = mkdtempSync(join(tmpdir(), 'reed-package-'))
process.on('exit', () => rmSync(work, { recursive: true, force: true, maxRetries: 5 }))

// Only what the app needs at run time. Everything it uses is already built into out/.
const staging = join(work, 'staging')
mkdirSync(`${staging}/out`, { recursive: true })
for (const part of ['main', 'preload', 'ui']) cpSync(`out/${part}`, `${staging}/out/${part}`, { recursive: true })
const { productName, description, author, type, main } = about
writeFileSync(`${staging}/package.json`, JSON.stringify({ name: about.name, productName, version, description, author, type, main }, null, 2))

const [built] = await packager({
  dir: staging,
  out: join(work, 'packed'),
  quiet: true,
  name: productName,
  executableName: platform === 'linux' ? 'reed' : productName,
  platform,
  arch,
  electronVersion: JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8')).version,
  appVersion: version,
  buildVersion: `${version}.${build}`,
  appBundleId: 'com.embeddedinc.reed',
  appCopyright: `© ${new Date().getFullYear()} Embedded Applications, Inc. MIT License.`,
  appCategoryType: 'public.app-category.productivity',
  icon: 'assets/icon/reed',
  asar: true,
  // In the resources folder. Electron's own licenses are next to the program.
  extraResource: ['LICENSE', collectLicenses()],
  prune: false,
  win32metadata: { CompanyName: 'Embedded Inc.', FileDescription: productName, ProductName: productName },
  extendInfo: {
    CFBundleDocumentTypes: [
      {
        CFBundleTypeName: 'Markdown document',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        LSItemContentTypes: ['net.daringfireball.markdown'],
        CFBundleTypeExtensions: ['md', 'markdown', 'mdown', 'mkd'],
      },
    ],
  },
})

// Closes ways to make the installed program run other code.
const program = { win32: 'Reed.exe', darwin: 'Reed.app', linux: 'reed' }[platform]
await flipFuses(join(built, program), {
  version: FuseVersion.V1,
  resetAdHocDarwinSignature: platform === 'darwin' && arch === 'arm64',
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: forTests,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: platform !== 'linux',
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
})

mkdirSync('dist', { recursive: true })
if (forTests) {
  const folder = join(tmpdir(), 'reed-for-tests')
  rmSync(folder, { recursive: true, force: true })
  await move(built, folder)
  console.log(`Built ${join(folder, program)}`)
} else {
  const folder = join(work, name)
  await move(built, folder)
  await { win32: packWindows, linux: packLinux, darwin: packMac }[platform](folder)
}

function packWindows(folder) {
  const zip = `dist/${name}.zip`
  const setup = `dist/${name}-setup.exe`
  rmSync(zip, { force: true })
  rmSync(setup, { force: true })
  // Windows has its own tar, which also makes zip files.
  run(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\tar.exe'), ['-a', '-c', '-f', zip, '-C', work, name])
  console.log(`Built ${zip}`)
  const values = { AppVersion: version, Build: build, SourceDir: folder, OutputDir: work, OutputName: `${name}-setup` }
  run(innoSetup, ['/Q', ...Object.entries(values).map(([key, value]) => `/D${key}=${value}`), 'scripts\\reed.iss'])
  // Made in the temporary folder too: a program watching dist/ can lock the installer while it is being written.
  copyFileSync(join(work, `${name}-setup.exe`), setup)
  console.log(`Built ${setup}`)
}

async function packLinux(folder) {
  // The app goes in a folder of its own, next to what installs it.
  await move(folder, `${folder}-app`)
  mkdirSync(folder)
  await move(`${folder}-app`, `${folder}/reed`)
  cpSync('assets/icon/reed.png', `${folder}/reed.png`)
  for (const script of ['install.sh', 'uninstall.sh']) {
    cpSync(`scripts/linux/${script}`, `${folder}/${script}`)
    chmodSync(`${folder}/${script}`, 0o755)
  }
  run('tar', ['-C', work, '-czf', `dist/${name}.tar.gz`, name])
  console.log(`Built dist/${name}.tar.gz`)
  if (dpkgDeb) packDeb(`${folder}/reed`)
  else console.log('Skipped the .deb package: it needs dpkg-deb')
}

/** A Debian package that installs for all users in /opt/reed and lets Reed use its sandbox under AppArmor. */
function packDeb(app) {
  const root = join(work, 'deb')
  const debArch = { x64: 'amd64', arm64: 'arm64' }[arch]
  mkdirSync(`${root}/DEBIAN`, { recursive: true })
  mkdirSync(`${root}/usr/bin`, { recursive: true })
  mkdirSync(`${root}/usr/share/applications`, { recursive: true })
  mkdirSync(`${root}/usr/share/icons/hicolor/512x512/apps`, { recursive: true })
  cpSync(app, `${root}/opt/reed`, { recursive: true, verbatimSymlinks: true })
  symlinkSync('/opt/reed/reed', `${root}/usr/bin/reed`)
  cpSync('assets/icon/reed.png', `${root}/usr/share/icons/hicolor/512x512/apps/com.embeddedinc.reed.png`)
  writeFileSync(
    `${root}/usr/share/applications/com.embeddedinc.reed.desktop`,
    [
      '[Desktop Entry]',
      'Type=Application',
      'Name=Reed',
      'GenericName=Markdown editor',
      'Comment=Write Markdown',
      'Exec=/opt/reed/reed %F',
      'Icon=com.embeddedinc.reed',
      'Terminal=false',
      'Categories=Office;TextEditor;',
      'MimeType=text/markdown;',
      'StartupWMClass=Reed',
      '',
    ].join('\n'),
  )
  for (const script of ['postinst', 'postrm']) {
    cpSync(`scripts/linux/deb/${script}`, `${root}/DEBIAN/${script}`)
    chmodSync(`${root}/DEBIAN/${script}`, 0o755)
  }
  const kib = Number(execFileSync('du', ['-sk', '--exclude=DEBIAN', root], { encoding: 'utf8' }).split('\t')[0])
  writeFileSync(
    `${root}/DEBIAN/control`,
    [
      'Package: reed',
      `Version: ${version}`,
      `Architecture: ${debArch}`,
      `Maintainer: ${author}`,
      `Installed-Size: ${kib}`,
      'Section: editors',
      'Priority: optional',
      // What Electron needs that a desktop system may lack. Ubuntu 24.04 renamed some of them.
      'Depends: libgtk-3-0 | libgtk-3-0t64, libnss3, libgbm1, libasound2 | libasound2t64, libxss1, libxtst6, xdg-utils',
      `Description: ${description}`,
      ' Reed shows Markdown, tables, math and Mermaid diagrams as they will look,',
      ' and shows the source where the cursor is.',
      '',
    ].join('\n'),
  )
  // Owned by root whoever builds it; xz, because older dpkg cannot read zstd.
  run('chmod', ['-R', 'u+rwX,go+rX,go-w', root])
  const deb = `dist/${name}.deb`
  run('dpkg-deb', ['--root-owner-group', '-Zxz', '--build', root, deb])
  console.log(`Built ${deb}`)
}

function packMac(folder) {
  rmSync(`dist/${name}.zip`, { force: true })
  // Keeps the links inside the app, which ordinary zip tools do not.
  run('ditto', ['-c', '-k', '--keepParent', `${folder}/Reed.app`, `dist/${name}.zip`])
  console.log(`Built dist/${name}.zip`)
}

/**
 * The licenses of the libraries built into Reed, in one file. The build lists the libraries' own;
 * this adds the notices some of them (Mermaid) carry for code they include from others.
 */
function collectLicenses() {
  const listed = readFileSync('out/ui/third-party-licenses.md', 'utf8')
  const notices = [...listed.matchAll(/^## (\S+) - /gm)]
    .map(([, library]) => `node_modules/${library}/THIRD_PARTY_NOTICES`)
    .filter((path) => existsSync(path))
    .map((path) => readFileSync(path, 'utf8').trim())
  const file = join(work, 'third-party-licenses.md')
  writeFileSync(file, [listed.trim(), ...notices, ''].join('\n\n'))
  return file
}

/** Renames a folder. On Windows, a virus scanner can hold a new program for some seconds. */
async function move(from, to) {
  for (let tries = 0; ; tries++) {
    try {
      return renameSync(from, to)
    } catch (error) {
      if (tries >= 60 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
      await wait(500)
    }
  }
}

/** The version of the last release tag, and the commits since. Without a tag, the version in package.json. */
function findVersion() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const [, tag, since] = /^v(\d+\.\d+\.\d+)-(\d+)-g/.exec(git('describe', '--tags', '--long', '--match', 'v[0-9]*', '--always')) ?? []
  return tag ? { version: tag, build: since } : { version: about.version, build: git('rev-list', '--count', 'HEAD') }
}

function hasProgram(program) {
  try {
    execFileSync(program, ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** Inno Setup's compiler. Its installer does not add it to PATH. */
function findInnoSetup() {
  const { LOCALAPPDATA = '', ProgramFiles = '' } = process.env
  const folders = [join(LOCALAPPDATA, 'Programs'), process.env['ProgramFiles(x86)'] ?? '', ProgramFiles]
  const found = folders.map((parent) => join(parent, 'Inno Setup 6', 'ISCC.exe')).find((path) => existsSync(path))
  if (!found) throw new Error('The installer needs Inno Setup: winget install JRSoftware.InnoSetup')
  return found
}
