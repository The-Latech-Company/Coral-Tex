[CmdletBinding()]
param(
    [string]$StoreMsixPath = "",
    [string]$Publisher = "CN=8E256462-91A2-4603-AE5E-E2962763C3B0",
    [string]$OutputDir = ""
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Resolve-SignTool {
    $sdkRoot = Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\bin"
    $candidates = @(
        Get-ChildItem -LiteralPath $sdkRoot -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -match '^\d+\.\d+\.\d+\.\d+$' } |
            Sort-Object { [version]$_.Name } -Descending |
            ForEach-Object { Join-Path $_.FullName "x64\signtool.exe" } |
            Where-Object { Test-Path -LiteralPath $_ }
    )
    if (-not $candidates.Count) {
        throw "signtool.exe was not found under '$sdkRoot'."
    }
    return $candidates[0]
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if (-not $StoreMsixPath) {
    $latestMsix = Get-ChildItem -LiteralPath (Join-Path $repoRoot "dist") -Filter "SHR.CoralTex_*_x64.msix" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if ($latestMsix) {
        $StoreMsixPath = $latestMsix.FullName
    } else {
        $StoreMsixPath = Join-Path $repoRoot "dist\SHR.CoralTex_1.2.0.0_x64.msix"
    }
}
if (-not $OutputDir) {
    $OutputDir = Join-Path $repoRoot "dist\test-sideload"
}

$resolvedStoreMsix = (Resolve-Path -LiteralPath $StoreMsixPath).Path
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null

$baseName = [System.IO.Path]::GetFileNameWithoutExtension($resolvedStoreMsix)
$testMsixPath = Join-Path $OutputDir "${baseName}_test.msix"
$cerPath = Join-Path $OutputDir "SHR.CoralTex_test.cer"

# Reuse matching local dev certificate if valid, otherwise create one in CurrentUser\My
$existingCert = Get-ChildItem -Path "Cert:\CurrentUser\My" |
    Where-Object {
        $_.Subject -eq $Publisher -and
        $_.NotAfter -gt (Get-Date).AddDays(7) -and
        $_.HasPrivateKey
    } |
    Sort-Object NotAfter -Descending |
    Select-Object -First 1

if (-not $existingCert) {
    $existingCert = New-SelfSignedCertificate `
        -Type Custom `
        -Subject $Publisher `
        -KeyUsage DigitalSignature `
        -FriendlyName "Coral TeX Local Sideload Test" `
        -CertStoreLocation "Cert:\CurrentUser\My" `
        -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}") `
        -NotAfter (Get-Date).AddYears(2)
}

Export-Certificate -Cert $existingCert -FilePath $cerPath -Force | Out-Null
Copy-Item -LiteralPath $resolvedStoreMsix -Destination $testMsixPath -Force

$signTool = Resolve-SignTool
& $signTool sign /fd SHA256 /sha1 $existingCert.Thumbprint $testMsixPath
if ($LASTEXITCODE -ne 0) {
    throw "signtool sign failed with exit code $LASTEXITCODE."
}

$sig = Get-AuthenticodeSignature -LiteralPath $testMsixPath
Write-Host "Test sideload package ready:"
Write-Host "  Certificate (.cer) : $cerPath"
Write-Host "  Signed Test MSIX   : $testMsixPath"
Write-Host "  Thumbprint         : $($existingCert.Thumbprint)"
Write-Host "  Signature Status   : $($sig.Status)"
