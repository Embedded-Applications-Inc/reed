; Inno Setup script for the Windows installer. scripts\package.mjs compiles it, and passes
;   AppVersion   0.4.0
;   Build        commits since the last release tag
;   SourceDir    the packed app (dist\reed-<version>-windows-x64)
;   OutputDir    where the installer goes
;   OutputName   its file name, without .exe
; Needs Inno Setup 6.3 or later.
;
; It first asks who to install for, which sets where the app goes:
;   only me     %LOCALAPPDATA%\Programs\Reed, without admin rights
;   all users   C:\Program Files\Reed, with admin rights
; Silent installs are for the current user unless given /ALLUSERS.
;
; Reed is added to the apps that Windows offers for Markdown files. Which one opens them stays
; the user's choice: Windows does not let an installer change it.

#ifndef AppVersion
  #error Run npm run package, which passes the version and folders
#endif

#define FullVersion (Build == "0" ? AppVersion : AppVersion + "+" + Build)

[Setup]
; Identifies Reed to later installers and the uninstaller. Never change it.
AppId={{E36EAC99-89B2-4DC7-A9A1-047B9DD83E4A}
AppName=Reed
AppVersion={#FullVersion}
AppVerName=Reed {#FullVersion}
AppPublisher=Embedded Inc
VersionInfoVersion={#AppVersion}.{#Build}
; An update doesn't ask who to install for: it uses the earlier install's choice.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DefaultDirName={autopf}\Reed
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; Electron needs Windows 10
MinVersion=10.0
SetupIconFile=..\assets\icon\reed.ico
UninstallDisplayIcon={app}\Reed.exe
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
; Compresses on several cores, in a 64-bit process of its own
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4
; An open Reed locks its files: offer to close it before replacing them.
CloseApplications=yes
RestartApplications=no
; Tells Explorer that the apps for Markdown files changed
ChangesAssociations=yes
OutputDir={#OutputDir}
OutputBaseFilename={#OutputName}

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
; Files that the new version may no longer have
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\locales"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Reed"; Filename: "{app}\Reed.exe"; Comment: "Write Markdown"; AppUserModelID: "com.embeddedinc.reed"
Name: "{autodesktop}\Reed"; Filename: "{app}\Reed.exe"; Comment: "Write Markdown"; AppUserModelID: "com.embeddedinc.reed"; Tasks: desktopicon

; HKA is HKLM when installing for all users, else HKCU.
[Registry]
Root: HKA; Subkey: "Software\Classes\Reed.Markdown"; ValueType: string; ValueData: "Markdown document"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\Reed.Markdown\DefaultIcon"; ValueType: string; ValueData: "{app}\Reed.exe,0"
Root: HKA; Subkey: "Software\Classes\Reed.Markdown\shell\open\command"; ValueType: string; ValueData: """{app}\Reed.exe"" ""%1"""
; Lists Reed in Settings > Apps > Default apps
Root: HKA; Subkey: "Software\Reed"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Reed\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Reed"
Root: HKA; Subkey: "Software\Reed\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "A Markdown editor that renders as you type"
Root: HKA; Subkey: "Software\Reed\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: "{app}\Reed.exe,0"
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Reed"; ValueData: "Software\Reed\Capabilities"; Flags: uninsdeletevalue
; Offers Reed for each kind of Markdown file
Root: HKA; Subkey: "Software\Classes\.md\OpenWithProgids"; ValueType: string; ValueName: "Reed.Markdown"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Reed\Capabilities\FileAssociations"; ValueType: string; ValueName: ".md"; ValueData: "Reed.Markdown"
Root: HKA; Subkey: "Software\Classes\.markdown\OpenWithProgids"; ValueType: string; ValueName: "Reed.Markdown"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Reed\Capabilities\FileAssociations"; ValueType: string; ValueName: ".markdown"; ValueData: "Reed.Markdown"
Root: HKA; Subkey: "Software\Classes\.mdown\OpenWithProgids"; ValueType: string; ValueName: "Reed.Markdown"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Reed\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mdown"; ValueData: "Reed.Markdown"
Root: HKA; Subkey: "Software\Classes\.mkd\OpenWithProgids"; ValueType: string; ValueName: "Reed.Markdown"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Reed\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mkd"; ValueData: "Reed.Markdown"

[Run]
Filename: "{app}\Reed.exe"; Description: "{cm:LaunchProgram,Reed}"; Flags: nowait postinstall skipifsilent

[Code]
{ A running program's file can't be opened for writing. }
function ReedRunning: Boolean;
var
  Exe: String;
  F: TFileStream;
begin
  Result := False;
  Exe := ExpandConstant('{app}\Reed.exe');
  if not FileExists(Exe) then exit;
  try
    F := TFileStream.Create(Exe, fmOpenReadWrite);
    F.Free;
  except
    Result := True;
  end;
end;

function InitializeUninstall: Boolean;
begin
  Result := True;
  while Result and ReedRunning do
    Result := SuppressibleMsgBox('Reed is running. Close it, then choose Retry.', mbError, MB_RETRYCANCEL, IDCANCEL) = IDRETRY;
end;
