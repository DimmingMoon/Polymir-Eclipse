# Windows x64, PowerShell 7
param([switch]$UseTestedBuild)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    if(!$UseTestedBuild){ & ./desktop/package.ps1 -Test }
    $csc="$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    $stage=New-Item -ItemType Directory -Force -Path "build/setup-$([guid]::NewGuid().ToString('N'))"
    $root=Join-Path $stage.FullName 'Polymir-Rust'
    New-Item -ItemType Directory -Path $root | Out-Null
    $files=@('Polymir.exe','WebView2Loader.dll','README.md','HAGEZI-LICENSE.txt','LUCIDE-LICENSE.txt')
    foreach($file in $files){Copy-Item "dist/Polymir-Rust/$file" $root}
    $files | Set-Content "$stage/files.txt" -Encoding utf8
    $flags=@('/nologo','/define:ZEN','/codepage:65001','/target:winexe','/platform:x64','/win32icon:desktop\ignis.ico')
    & $csc @flags "/resource:$stage\files.txt,Files" "/out:$root\Uninstall.exe" installer\Uninstall.cs
    if($LASTEXITCODE){throw 'Uninstaller failed'}
    Get-ChildItem $root -File | ForEach-Object {"$((Get-FileHash $_.FullName).Hash)  $($_.Name)"} | Set-Content "$stage/checksums.txt" -Encoding ascii
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($root,"$stage/payload.zip",[IO.Compression.CompressionLevel]::Optimal,$true)
    $setup="$PWD\dist\Polymir-2.0.2-Windows-x64-Setup.exe"
    $wpf=Join-Path (Split-Path $csc) 'WPF'
    & $csc @flags "/reference:$wpf\PresentationFramework.dll" "/reference:$wpf\PresentationCore.dll" "/reference:$wpf\WindowsBase.dll" /reference:System.Xaml.dll "/resource:$stage\checksums.txt,Checksums" /resource:installer\Zen.xaml,Layout /resource:app\ui\zen-dark.png,Landscape /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/resource:$stage\payload.zip,Payload" "/out:$setup" installer\Setup.cs installer\Zen.cs
    if($LASTEXITCODE){throw 'Setup failed'}
    $verify="$stage/verify"
    $test=Start-Process -FilePath $setup -ArgumentList '--verify',"`"$verify`"" -PassThru -WindowStyle Hidden
    if(!$test.WaitForExit(30000) -or $test.ExitCode){throw 'Setup verification failed'}
    foreach($item in Get-ChildItem $root -File){
        if((Get-FileHash $item.FullName).Hash -ne (Get-FileHash "$verify/$($item.Name)").Hash){throw "Mismatch $item"}
    }
    Write-Output 'Installer payload verified'
    Write-Output $stage.FullName
    Get-ChildItem dist/Polymir-*-* -File | Sort-Object Name | ForEach-Object {"$((Get-FileHash $_.FullName).Hash)  $($_.Name)"} | Set-Content dist/SHA256SUMS.txt
    Get-FileHash $setup
} finally {
    Pop-Location
}
