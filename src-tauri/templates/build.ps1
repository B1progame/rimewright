# Builds this mod into {{ID_PLUGIN}}.dll next to mod.json. Needs Visual Studio 2022+ (C++ workload with clang-cl, CMake, Ninja) and git.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -property installationPath
if (-not $vs) { throw 'Visual Studio with the C++ workload was not found.' }
$cmake = Join-Path $vs 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
$ninja = Join-Path $vs 'Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja\ninja.exe'
$llvm = Join-Path $vs 'VC\Tools\Llvm\x64\bin'
$devcmd = Join-Path $vs 'Common7\Tools\VsDevCmd.bat'
$envLines = & cmd.exe /d /c ('call "{0}" -arch=x64 -host_arch=x64 >nul && set' -f $devcmd)
foreach ($l in $envLines) { if ($l -match '^([^=]+)=(.*)$') { [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process') } }
$env:Path = "$llvm;$(Split-Path $cmake);$(Split-Path $ninja);$env:Path"
# build outside OneDrive-synced folders to keep it fast
$build = Join-Path $env:LOCALAPPDATA 'Rimewright\build\{{ID}}'
& $cmake -S $here -B $build -G Ninja "-DCMAKE_CXX_COMPILER=$llvm\clang-cl.exe" "-DCMAKE_MAKE_PROGRAM=$ninja" -DCMAKE_BUILD_TYPE=Release -DCMAKE_LINKER_TYPE=LLD -DCMAKE_CXX_SCAN_FOR_MODULES=OFF
if ($LASTEXITCODE -ne 0) { throw 'CMake configure failed.' }
& $cmake --build $build --parallel
if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
$dll = Get-ChildItem $build -Filter '*{{ID_PLUGIN}}*.dll' -Recurse | Select-Object -First 1
if (-not $dll) { throw 'The plugin DLL was not produced.' }
Copy-Item $dll.FullName (Join-Path $here '{{ID_PLUGIN}}.dll') -Force
Write-Host "Built $($dll.Name)"
