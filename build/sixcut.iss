; Inno Setup script for the Sixcut Windows installer. Run through build/win.mjs.
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{7E0C2B4A-5D3F-4B7E-9A61-53C7A9D40C11}
AppName=Sixcut
AppVersion={#AppVersion}
AppPublisher=Sixcut
; Installed per user, so no administrator password is needed.
DefaultDirName={localappdata}\Programs\Sixcut
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
DisableDirPage=yes
OutputDir=..\dist
OutputBaseFilename=Sixcut-Setup-{#AppVersion}
SetupIconFile=..\dist\sixcut.ico
UninstallDisplayIcon={app}\Sixcut.exe
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Tasks]
Name: "desktopicon"; Description: "Put a Sixcut shortcut on the desktop"

[Files]
Source: "..\dist\Sixcut\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Sixcut"; Filename: "{app}\Sixcut.exe"
Name: "{autodesktop}\Sixcut"; Filename: "{app}\Sixcut.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Sixcut.exe"; Description: "Start Sixcut"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/f /im Sixcut.exe"; Flags: runhidden; RunOnceId: "StopTray"
Filename: "{sys}\taskkill.exe"; Parameters: "/f /t /im sixcut-engine.exe"; Flags: runhidden; RunOnceId: "StopEngine"

[Registry]
; "Start with Windows", if it was switched on from the icon near the clock, goes away with the app.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "Sixcut"; Flags: dontcreatekey uninsdeletevalue

[InstallDelete]
; Files of an older version that the new one no longer has.
Type: filesandordirs; Name: "{app}\public"
Type: filesandordirs; Name: "{app}\src"

[Code]
// An update cannot replace files that are in use, so a running Sixcut is stopped first.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  // The icon near the clock first, then the engine and any FFmpeg it started.
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/f /im Sixcut.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/f /t /im sixcut-engine.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Sleep(600);
  Result := '';
end;
