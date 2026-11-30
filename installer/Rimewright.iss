; Inno Setup script for Rimewright: one installer with the app, the MCP server and the mod/pack workspace.
; Build with installer\build.ps1 (needs Inno Setup 6).
#define AppName "Rimewright"
#define AppVersion GetEnv("BOREAL_VERSION")
#if AppVersion == ""
  #define AppVersion "0.3.8"
#endif
#define BuildDir GetEnv("BOREAL_BUILD_DIR")
#if BuildDir == ""
  #define BuildDir "D:\Game\Boreal-Build\studio-target\release"
#endif

[Setup]
AppId={{7C0B3E52-5A1D-4F5B-9B1E-2D6A8C4F10B1}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=B1progame (aka Benji)
VersionInfoCompany=B1progame (aka Benji)
VersionInfoDescription=Rimewright Setup
AppCopyright=Copyright (c) B1progame (aka Benji)
AppPublisherURL=https://github.com/B1progame/rimewright
AppSupportURL=https://github.com/B1progame/rimewright/issues
DefaultDirName={autopf}\Rimewright
DefaultGroupName=Rimewright
UninstallDisplayIcon={app}\rimewright.exe
SetupIconFile=..\src-tauri\icons\icon.ico
OutputDir=..\dist
OutputBaseFilename=Rimewright-Setup-{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
; administrator rights are needed once, to add the Windows Firewall rules (so Windows stops asking about private/public networks)
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes
RestartApplications=no
UsedUserAreasWarning=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "german"; MessagesFile: "compiler:Languages\German.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"
Name: "firewall"; Description: "Allow Rimewright and the Bedrock server through Windows Firewall (private and public networks)"; GroupDescription: "Network:"
Name: "workspace"; Description: "Create the mod workspace in Documents\Rimewright Workspace (Endstone mods, Minecraft packs, AI agent rules)"; GroupDescription: "Workspace:"

[Files]
Source: "{#BuildDir}\rimewright.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#BuildDir}\rimewright-mcp.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "workspace\MCP-SETUP.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "workspace\*"; DestDir: "{userdocs}\Rimewright Workspace"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall; Tasks: workspace

[Icons]
Name: "{group}\Rimewright"; Filename: "{app}\rimewright.exe"
Name: "{group}\Uninstall Rimewright"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Rimewright"; Filename: "{app}\rimewright.exe"; Tasks: desktopicon

[Run]
; remove old rules first so reinstalling never stacks duplicates, then add inbound allow rules for private AND public profiles
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Rimewright - app"""; Flags: runhidden; Tasks: firewall
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Rimewright - app"" dir=in action=allow program=""{app}\rimewright.exe"" enable=yes profile=private,public"; Flags: runhidden; Tasks: firewall
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Rimewright - bedrock_server"""; Flags: runhidden; Tasks: firewall
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Rimewright - bedrock_server"" dir=in action=allow program=""{userappdata}\dev.boreal.studio\server\bedrock_server.exe"" enable=yes profile=private,public"; Flags: runhidden; Tasks: firewall
Filename: "{app}\rimewright.exe"; Description: "Launch Rimewright"; Flags: nowait postinstall runasoriginaluser

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Rimewright - app"""; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Rimewright - bedrock_server"""; Flags: runhidden

[Code]
// Tell the app where the workspace is, so its mods folder defaults to <workspace>\Endstone\1.26.65
procedure CurStepChanged(CurStep: TSetupStep);
var
  dir: string;
begin
  if (CurStep = ssPostInstall) and WizardIsTaskSelected('workspace') then
  begin
    dir := ExpandConstant('{userappdata}\dev.boreal.studio');
    ForceDirectories(dir);
    SaveStringToFile(dir + '\workspace.txt', ExpandConstant('{userdocs}\Rimewright Workspace'), False);
  end;
end;
