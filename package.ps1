$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$version=(Get-Content app/package.json -Raw | ConvertFrom-Json).devDependencies.electron
$target='dist/Polymir-1.0'
if (!(Test-Path "$target/Polymir.exe")){
  New-Item -ItemType Directory -Force build,$target | Out-Null
  $file="electron-v$version-win32-x64.zip"
  $url="https://github.com/electron/electron/releases/download/v$version"
  if(!(Test-Path "build/$file")){curl.exe -fsSL --retry 2 "$url/$file" -o "build/$file"}
  $hash=(Get-FileHash "build/$file").Hash
  if (!((curl.exe -fsSL "$url/SHASUMS256.txt") -match "$hash\s+\*?$file")) {throw 'Checksum mismatch'}
  tar.exe -xf "build/$file" -C $target
  Rename-Item "$target/electron.exe" Polymir.exe
}
New-Item -ItemType Directory -Force "$target/resources/app" | Out-Null
Copy-Item app/* "$target/resources/app/" -Recurse -Force
if(Test-Path "$target/resources/default_app.asar"){Remove-Item -LiteralPath "$target/resources/default_app.asar"}
$shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut("$PSScriptRoot\Polymir 1.0.lnk")
$shortcut.TargetPath="$PSScriptRoot\$target\Polymir.exe"
$shortcut.WorkingDirectory="$PSScriptRoot\$target"
$shortcut.IconLocation="$PSScriptRoot\app\logo.ico"
$shortcut.Save()
