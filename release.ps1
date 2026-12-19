$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
& ./installer/channel.ps1
& ./package.ps1
$csc="$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$root=(Resolve-Path dist/Polymir-1.0).Path
Get-ChildItem $root -File -Recurse | Where-Object Name -ne 'Uninstall.exe' | ForEach-Object {$_.FullName.Substring($root.Length+1)} | Set-Content build/files.txt -Encoding utf8
& $csc /nologo /codepage:65001 /target:winexe /win32icon:app\logo.ico /resource:build\files.txt,Files /out:dist\Polymir-1.0\Uninstall.exe installer\Uninstall.cs
if($LASTEXITCODE){throw 'Uninstaller failed'}
tar.exe -a -cf dist/Polymir-1.0-Windows.zip -C dist Polymir-1.0
if($LASTEXITCODE){throw 'Zip failed'}
& $csc /nologo /codepage:65001 /target:winexe /platform:x64 /win32icon:app\logo.ico /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /resource:dist\Polymir-1.0-Windows.zip,Payload /out:dist\Polymir-Setup.exe installer\Setup.cs
if($LASTEXITCODE){throw 'Installer failed'}
$test='build/installed-'+[guid]::NewGuid().ToString('N')
$p=Start-Process -FilePath "$PWD/dist/Polymir-Setup.exe" -ArgumentList '--verify',$test -PassThru -WindowStyle Hidden -Wait
if($p.ExitCode){throw 'Verify failed'}
foreach($item in Get-ChildItem $root -File -Recurse){
  $path=Join-Path $test $item.FullName.Substring($root.Length+1)
  if((Get-FileHash $item.FullName).Hash -ne (Get-FileHash $path).Hash){throw "Hash mismatch $path"}
}
Write-Output "Installer verified in $test"
& ./installer/channel.ps1 -PublishMetadata
