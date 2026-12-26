# Run in PowerShell 7 under the Windows account that owns the release key.
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$dir=Join-Path $env:LOCALAPPDATA 'Polymir-Signing'
$ks=Join-Path $dir 'polymir-release.p12'
$secret=Join-Path $dir 'release.dpapi'
$apk=Join-Path $root 'dist/Polymir-2.0.2-Android.apk'
$unsigned=Join-Path $PSScriptRoot 'build/outputs/apk/release/Polymir-release-unsigned.apk'
if(!(Test-Path $unsigned)){throw 'Build assembleRelease first'}
$signer=Join-Path $env:ANDROID_HOME 'build-tools/36.0.0/apksigner.bat'
if(!(Test-Path $signer)){throw 'Set ANDROID_HOME and install Android build tools 36.0.0'}
New-Item $dir -ItemType Directory -Force | Out-Null
if(!(Test-Path $secret)){
    if(Test-Path $ks){throw 'Missing password for existing key'}
    $bytes=[Security.Cryptography.RandomNumberGenerator]::GetBytes(36)
    [Convert]::ToBase64String($bytes) | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $secret
}
$pass=Get-Content $secret -Raw | ForEach-Object {ConvertTo-SecureString $_.Trim()}
try{
    $env:POLYMIR_STORE_PASS=[Net.NetworkCredential]::new('',$pass).Password
    if(!(Test-Path $ks)){
        & "$env:JAVA_HOME/bin/keytool.exe" -genkeypair -alias polymir -keystore $ks -storetype PKCS12 -storepass:env POLYMIR_STORE_PASS -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=Polymir Android'
        if($LASTEXITCODE){throw 'Key generation failed'}
    }
    & $signer sign --ks $ks --ks-key-alias polymir --ks-pass env:POLYMIR_STORE_PASS --v4-signing-enabled false --out $apk $unsigned
    if($LASTEXITCODE){throw 'Signing failed'}
    & $signer verify --verbose --print-certs $apk
    if($LASTEXITCODE){throw 'Invalid APK'}
}finally{
    Remove-Item Env:POLYMIR_STORE_PASS -ErrorAction SilentlyContinue
    $pass.Dispose()
}
