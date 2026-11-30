# Creates a new Endstone mod in .\1.26.65\<id> from .\_template
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$version = '1.26.65'
$id = Read-Host 'Mod id (lowercase letters, digits, - or _, e.g. world-map)'
if ($id -notmatch '^[a-z][a-z0-9_-]{0,39}$') { throw 'Invalid id.' }
$name = Read-Host 'Display name'
if (-not $name) { $name = $id }
$desc = Read-Host 'Short description'
if (-not $desc) { $desc = 'A Rimewright mod' }
$dir = Join-Path $root "$version\$id"
if (Test-Path $dir) { throw "$dir already exists." }
$plug = $id -replace '-', '_'
$cmd = (($id -replace '[^a-z0-9]', '')); if ($cmd.Length -gt 16) { $cmd = $cmd.Substring(0, 16) }
$class = (($id -split '[-_]' | Where-Object { $_ } | ForEach-Object { $_.Substring(0, 1).ToUpper() + $_.Substring(1) }) -join '') + 'Plugin'
function Fill([string]$t) { $t.Replace('{{ID_PLUGIN}}', $plug).Replace('{{ID_CMD}}', $cmd).Replace('{{ID}}', $id).Replace('{{CLASS}}', $class).Replace('{{NAME}}', $name).Replace('{{DESCRIPTION}}', $desc.Replace('"', "'")) }
New-Item -ItemType Directory -Force (Join-Path $dir 'src'), (Join-Path $dir 'ui') | Out-Null
$map = @{ 'plugin.cpp' = 'src\plugin.cpp'; 'studio.h' = 'src\studio.h'; 'CMakeLists.txt' = 'CMakeLists.txt'; 'build.ps1' = 'build.ps1'; 'ui_index.html' = 'ui\index.html' }
foreach ($k in $map.Keys) { Set-Content -LiteralPath (Join-Path $dir $map[$k]) -Value (Fill (Get-Content -LiteralPath (Join-Path $root "_template\$k") -Raw)) -Encoding utf8 -NoNewline }
$manifest = [ordered]@{ id = $id; name = $name; version = '0.1.0'; author = ''; description = $desc; plugin = "$plug.dll"; page = 'ui/index.html'; permissions = @('events', 'console') }
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dir 'mod.json') -Encoding utf8
Set-Content -LiteralPath (Join-Path $dir 'README.md') -Value "# $name`n`n$desc`n" -Encoding utf8
Write-Host "Created $dir"
Write-Host 'Next: edit src\plugin.cpp, run build.ps1, then enable the mod in Rimewright > Mods.'
Start-Process explorer.exe $dir
