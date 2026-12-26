# Windows x64, PowerShell 7
param([switch]$Test)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (!(Get-Command cargo -ErrorAction SilentlyContinue)) {
        $env:Path = "$HOME\.cargo\bin;$env:Path"
    }
    $hostTriple = ((rustc -vV | Select-String '^host: ').Line -split ' ')[1]
    if ($hostTriple -notmatch '^x86_64-pc-windows-(gnu|msvc)$') { throw 'Требуется Rust для Windows x64.' }
    if ($hostTriple.EndsWith('gnu') -and !$env:RUSTFLAGS) { $env:RUSTFLAGS = '-C link-self-contained=yes' }
    cargo build --locked --release
    if ($LASTEXITCODE) { throw 'Ошибка сборки Rust' }
    $meta = cargo metadata --locked --format-version 1 --filter-platform $hostTriple | ConvertFrom-Json -Depth 100
    if ($LASTEXITCODE) { throw 'Ошибка чтения зависимостей' }
    $release = Join-Path $meta.target_directory 'release'
    $folder = Join-Path $PSScriptRoot '..\dist\Polymir-Rust'
    New-Item -ItemType Directory -Force -Path $folder | Out-Null
    $exe = Join-Path $folder 'Polymir.exe'
    Copy-Item (Join-Path $release 'polymir.exe') $exe -Force
    if ($hostTriple.EndsWith('gnu')) {
        $manifest = ($meta.packages | Where-Object name -eq 'webview2-com-sys').manifest_path
        $loader = Join-Path (Split-Path $manifest) 'x64\WebView2Loader.dll'
        Copy-Item $loader $folder -Force
    }
    Copy-Item ../app/ui/*-LICENSE.txt,README.md $folder -Force
    if ($Test) {
        $run = Start-Process -FilePath $exe -ArgumentList '--smoke' -WindowStyle Hidden -PassThru
        if (!$run.WaitForExit(40000)) { throw 'Тест не завершился за 40 секунд' }
        $report = Join-Path $env:TEMP "polymir-test-$($run.Id)\result.json"
        if (Test-Path $report) { Get-Content $report }
        if ($run.ExitCode -ne 0 -or !(Test-Path $report)) { throw "Сбой проверки $report" }
        Write-Output $report
    }
    Compress-Archive -Path $folder -DestinationPath "$folder.zip" -Force
    Get-Item $exe,"$folder.zip" | Select-Object FullName,Length
} finally {
    Pop-Location
}
