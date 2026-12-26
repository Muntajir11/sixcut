// Ask the operating system for a file or folder with its own, familiar dialog.
// Returns { path }, { canceled: true } or { unsupported: true } when this computer has no such dialog.
import { spawn } from 'node:child_process';

const run = (cmd, args) => new Promise((resolve) => {
  const child = spawn(cmd, args, { windowsHide: true });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.on('error', (e) => resolve({ missing: e.code === 'ENOENT' }));
  child.on('close', (code) => resolve({ code, out: out.replace(/[\r\n]+$/, '') }));
});

const WINDOWS = (folder) => `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
# A tiny invisible window on top, so the dialog opens in front of Sixcut instead of behind it.
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen'; Width = 1; Height = 1 }
$owner.Show(); $owner.Activate()
${folder
  ? "$d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Choose the folder Sixcut should watch'; $d.ShowNewFolderButton = $true"
  : "$d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = 'Choose a video'; $d.Filter = 'Videos|*.mp4;*.mov;*.mkv;*.webm;*.avi;*.m4v|All files|*.*'"}
if ($d.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write(${folder ? '$d.SelectedPath' : '$d.FileName'}) } else { [Console]::Out.Write('::closed::') }
$owner.Close()`;

export async function pickNative(kind) {
  const folder = kind === 'folder';
  let result;
  if (process.platform === 'win32') {
    result = await run('powershell.exe', ['-NoProfile', '-STA', '-Command', WINDOWS(folder)]);
  } else if (process.platform === 'darwin') {
    result = await run('osascript', ['-e', folder
      ? 'POSIX path of (choose folder with prompt "Choose the folder Sixcut should watch")'
      // No type filter: macOS greys out .mkv and other files it has no viewer for. Sixcut checks the file itself.
      : 'POSIX path of (choose file with prompt "Choose a video")']);
  } else {
    result = await run('zenity', folder
      ? ['--file-selection', '--directory', '--title=Choose the folder Sixcut should watch']
      : ['--file-selection', '--title=Choose a video', '--file-filter=Videos | *.mp4 *.mov *.mkv *.webm *.avi *.m4v *.MP4 *.MOV *.MKV *.WEBM *.AVI *.M4V', '--file-filter=All files | *']);
    if (result.missing) result = await run('kdialog', folder ? ['--getexistingdirectory', '.'] : ['--getopenfilename', '.', 'Videos (*.mp4 *.mov *.mkv *.webm *.avi *.m4v)']);
  }
  if (result.missing || (result.code !== 0 && result.code !== 1)) return { unsupported: true };
  if (result.out === '::closed::') return { canceled: true };
  // On Windows, no answer at all means the dialog never opened (a locked-down PC), so the app shows its own list.
  if (!result.out) return process.platform === 'win32' ? { unsupported: true } : { canceled: true };
  return { path: result.out.replace(/\/$/, '') };
}
