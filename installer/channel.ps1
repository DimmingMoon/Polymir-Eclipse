param([switch]$PublishMetadata,[switch]$Zen)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$name='Polymir.Local.Release.1'
$publicPath='app/ui/release-key.js'
if(![Security.Cryptography.CngKey]::Exists($name)){
  if(Test-Path $publicPath){throw 'The original Windows signing key is not available. Keep the existing public key.'}
  $p=[Security.Cryptography.CngKeyCreationParameters]::new()
  $p.KeyUsage=[Security.Cryptography.CngKeyUsages]::Signing
  $p.Parameters.Add([Security.Cryptography.CngProperty]::new('Length',[BitConverter]::GetBytes([int]3072),0))
  $k=[Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::Rsa,$name,$p)
} else {$k=[Security.Cryptography.CngKey]::Open($name)}
$rsa=[Security.Cryptography.RSACng]::new($k)
try {
  $pub=[Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo())
  $source="const releasePublicKey='$pub'"
  if(Test-Path $publicPath){
    if((Get-Content $publicPath -Raw).Trim() -cne $source){throw 'Signing key mismatch'}
  }else{$source | Set-Content $publicPath -Encoding utf8}
  if($PublishMetadata){
    $files=@{}
    $version=(Get-Content app/package.json -Raw|ConvertFrom-Json).version
    $build=10
    $packages=@(@('android','Polymir-1.0-Android.apk'),@('windows','Polymir-Setup.exe'))
    if($Zen){
      $version='2.0.2'
      $build=22
      $packages=@(@('android',"Polymir-$version-Android.apk"),@('windows',"Polymir-$version-Windows-x64-Setup.exe"))
    }
    foreach($pair in $packages){
      $file=Get-Item "dist/$($pair[1])"
      $files[$pair[0]]=@{file=$file.Name;sha256=(Get-FileHash $file.FullName).Hash.ToLowerInvariant();size=$file.Length}
    }
    $data=@{version=$version;build=$build;files=$files} | ConvertTo-Json -Compress -Depth 5
    $bytes=[Text.Encoding]::UTF8.GetBytes($data)
    $sig=$rsa.SignData($bytes,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
    @{payload=[Convert]::ToBase64String($bytes);signature=[Convert]::ToBase64String($sig)} | ConvertTo-Json | Set-Content dist/releases.json -Encoding utf8
  }
}finally{$rsa.Dispose();$k.Dispose()}
