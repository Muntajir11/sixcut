// Builds dist/Sixcut-Setup-<version>.exe: one file a creator double-clicks, with Node.js and
// FFmpeg inside, so nothing else has to be installed.   Usage: node build/win.mjs
// Needs Windows, FFmpeg on PATH (the copy that gets bundled) and Inno Setup 6.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.dirname(import.meta.dirname);
const dist = path.join(root, 'dist');
const app = path.join(dist, 'Sixcut');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const where = (name) => execFileSync('where', [name], { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' });

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(app, { recursive: true });

// Only what is listed here is shipped. Never the data folder, .env or the private folder.
const SHIP = ['server.mjs', 'package.json', 'LICENSE', 'README.md', 'src', 'public', 'docs', 'node_modules', 'oauth-client.json'];
for (const name of SHIP) {
  const from = path.join(root, name);
  if (fs.existsSync(from)) fs.cpSync(from, path.join(app, name), { recursive: true });
}
console.log(fs.existsSync(path.join(app, 'oauth-client.json'))
  ? 'One-click YouTube sign-in: included (oauth-client.json).'
  : 'One-click YouTube sign-in: not included (no oauth-client.json). Users will enter their own keys.');

// The engine is Node.js under its own name, so stopping Sixcut never stops another Node program.
fs.copyFileSync(process.execPath, path.join(app, 'sixcut-engine.exe'));
for (const tool of ['ffmpeg', 'ffprobe']) fs.copyFileSync(where(tool), path.join(app, `${tool}.exe`));
// The FFmpeg that gets bundled must be able to do everything Sixcut asks of it.
const filters = execFileSync(path.join(app, 'ffmpeg.exe'), ['-hide_banner', '-filters'], { encoding: 'utf8' });
for (const filter of ['whisper', 'subtitles', 'loudnorm', 'boxblur']) {
  if (!new RegExp(`\\s${filter}\\s`).test(filters)) throw new Error(`The FFmpeg on PATH has no "${filter}" filter. Install a full build of FFmpeg 8 or newer.`);
}

fs.writeFileSync(path.join(app, 'THIRD-PARTY.txt'), [
  'Sixcut includes these programs, unchanged:',
  '',
  'FFmpeg (ffmpeg.exe, ffprobe.exe), licensed under the GNU General Public License version 3.',
  'Source code: https://ffmpeg.org/download.html . Windows build by Gyan Doshi: https://www.gyan.dev/ffmpeg/builds/',
  '',
  `Node.js ${process.version} (sixcut-engine.exe), MIT licence. Source code: https://nodejs.org`,
  '',
].join('\r\n'));

// Icon: the brand mark, scaled from brand/icon-1024.png into a Windows .ico.
const ico = path.join(dist, 'sixcut.ico');
run('powershell', ['-NoProfile', '-Command', `
  Add-Type -AssemblyName System.Drawing
  $src = [System.Drawing.Image]::FromFile('${path.join(root, 'brand', 'icon-1024.png').replaceAll("'", "''")}')
  $b = New-Object System.Drawing.Bitmap 256,256
  $g = [System.Drawing.Graphics]::FromImage($b)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'
  $g.DrawImage($src, 0, 0, 256, 256)
  $m = New-Object System.IO.MemoryStream
  $b.Save($m, [System.Drawing.Imaging.ImageFormat]::Png)
  $png = $m.ToArray()
  $o = [System.IO.File]::Create('${ico.replaceAll("'", "''")}')
  $w = New-Object System.IO.BinaryWriter $o
  $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]1)
  $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0)
  $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$png.Length); $w.Write([uint32]22)
  $w.Write($png); $w.Close()
`]);

// A small native launcher, built with the C# compiler that ships with Windows.
const csc = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
run(csc, ['/nologo', '/target:winexe', '/optimize', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', `/win32icon:${ico}`, `/out:${path.join(app, 'Sixcut.exe')}`, path.join(root, 'build', 'launcher.cs')]);

const iscc = [process.env.ISCC, path.join(process.env.LOCALAPPDATA, 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  path.join(process.env['ProgramFiles(x86)'], 'Inno Setup 6', 'ISCC.exe')].find((p) => p && fs.existsSync(p));
if (!iscc) throw new Error('Inno Setup 6 was not found. Install it with: winget install JRSoftware.InnoSetup');
run(iscc, ['/Qp', `/DAppVersion=${version}`, path.join(root, 'build', 'sixcut.iss')]);

const setup = path.join(dist, `Sixcut-Setup-${version}.exe`);
console.log(`\nBuilt ${setup} (${Math.round(fs.statSync(setup).size / 1048576)} MB)`);
