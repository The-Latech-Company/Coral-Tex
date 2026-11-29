[CmdletBinding()]
param(
    [string]$IdentityName = "SHR.CoralTex",
    [string]$Publisher = "CN=8E256462-91A2-4603-AE5E-E2962763C3B0",
    [string]$PublisherDisplayName = "SHRØ",
    [string]$DisplayName = "Coral TeX",
    [string]$Version = "1.0.0.0",
    [string]$Architecture = "x64",
    [switch]$SkipBuild,
    [switch]$SkipFrontendBuild
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Resolve-SdkTool([string]$ToolName) {
    $sdkRoot = Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\bin"
    $candidates = @(
        Get-ChildItem -LiteralPath $sdkRoot -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -match '^\d+\.\d+\.\d+\.\d+$' } |
            Sort-Object { [version]$_.Name } -Descending |
            ForEach-Object { Join-Path $_.FullName "x64\$ToolName" } |
            Where-Object { Test-Path -LiteralPath $_ }
    )
    if (-not $candidates.Count) {
        throw "$ToolName was not found under '$sdkRoot'. Install the Windows 10/11 SDK."
    }
    return $candidates[0]
}

function Save-ResizedPng {
    param(
        [System.Drawing.Image]$SourceImage,
        [string]$DestPath,
        [int]$CanvasWidth,
        [int]$CanvasHeight,
        [int]$DrawWidth = 0,
        [int]$DrawHeight = 0,
        [switch]$InvertToWhite
    )
    if ($DrawWidth -le 0) { $DrawWidth = $CanvasWidth }
    if ($DrawHeight -le 0) { $DrawHeight = $CanvasHeight }
    $bmp = New-Object System.Drawing.Bitmap($CanvasWidth, $CanvasHeight, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $gfx = [System.Drawing.Graphics]::FromImage($bmp)
    $gfx.Clear([System.Drawing.Color]::Transparent)
    $gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $gfx.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $offsetX = [int](($CanvasWidth - $DrawWidth) / 2)
    $offsetY = [int](($CanvasHeight - $DrawHeight) / 2)
    if ($InvertToWhite) {
        $matrix = New-Object System.Drawing.Imaging.ColorMatrix
        $matrix.Matrix00 = -1; $matrix.Matrix11 = -1; $matrix.Matrix22 = -1
        $matrix.Matrix40 = 0.97; $matrix.Matrix41 = 0.97; $matrix.Matrix42 = 0.96
        $attrs = New-Object System.Drawing.Imaging.ImageAttributes
        $attrs.SetColorMatrix($matrix)
        $destRect = New-Object System.Drawing.Rectangle($offsetX, $offsetY, $DrawWidth, $DrawHeight)
        $gfx.DrawImage($SourceImage, $destRect, 0, 0, $SourceImage.Width, $SourceImage.Height, [System.Drawing.GraphicsUnit]::Pixel, $attrs)
        $attrs.Dispose()
    } else {
        $gfx.DrawImage($SourceImage, $offsetX, $offsetY, $DrawWidth, $DrawHeight)
    }
    $gfx.Dispose()
    $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

function Escape-Xml([string]$Value) {
    return [System.Security.SecurityElement]::Escape($Value)
}

# Validate Store version format (4 numeric parts, Major > 0, Revision == 0)
$parsedVersion = $null
if (-not [version]::TryParse($Version, [ref]$parsedVersion) -or $parsedVersion.Build -lt 0 -or $parsedVersion.Revision -lt 0) {
    throw "MSIX Version '$Version' must have four numeric components (e.g. 1.0.0.0)."
}
if ($parsedVersion.Major -le 0) {
    throw "MSIX Major version must be nonzero (got '$Version')."
}
if ($parsedVersion.Revision -ne 0) {
    throw "MSIX fourth version component must be 0 for Microsoft Store submission (got '$Version')."
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$srcTauri = Join-Path $repoRoot "src-tauri"
$releaseDir = Join-Path $srcTauri "target\release"
$exePath = Join-Path $releaseDir "CoralTeX.exe"
$iconsDir = Join-Path $srcTauri "icons"
$stagingDir = Join-Path $srcTauri "target\msix-staging"
$distDir = Join-Path $repoRoot "dist"
$msixFileName = "${IdentityName}_${Version}_${Architecture}.msix"
$msixPath = Join-Path $distDir $msixFileName
$receiptPath = Join-Path $distDir "${IdentityName}_${Version}_${Architecture}.receipt.json"

if (-not $SkipBuild) {
    Push-Location $repoRoot
    $tempTauriConfig = $null
    try {
        $buildRsPath = Join-Path $srcTauri "build.rs"
        if (Test-Path -LiteralPath $buildRsPath) {
            (Get-Item -LiteralPath $buildRsPath).LastWriteTime = Get-Date
        }
        if ($SkipFrontendBuild) {
            Write-Host "[1/5] Compiling Tauri release binary (using existing out/ bundle)..."
            $tempTauriConfig = Join-Path $env:TEMP ("coral_tauri_nobuild_" + [Guid]::NewGuid().ToString("N") + ".json")
            [System.IO.File]::WriteAllText($tempTauriConfig, '{"build":{"beforeBuildCommand":""}}', [System.Text.UTF8Encoding]::new($false))
            & pnpm exec tauri build --no-bundle --config $tempTauriConfig
        } else {
            Write-Host "[1/5] Building Next.js frontend and Tauri release binary..."
            & pnpm exec tauri build --no-bundle
        }
        if ($LASTEXITCODE -ne 0) {
            throw "tauri build --no-bundle failed with exit code $LASTEXITCODE."
        }
    } finally {
        if ($tempTauriConfig -and (Test-Path -LiteralPath $tempTauriConfig)) {
            Remove-Item -LiteralPath $tempTauriConfig -Force
        }
        Pop-Location
    }
}

if (-not (Test-Path -LiteralPath $exePath)) {
    throw "Expected release executable was not found at '$exePath'."
}

Write-Host "[2/4] Preparing clean MSIX staging directory..."
if (Test-Path -LiteralPath $stagingDir) {
    Remove-Item -LiteralPath $stagingDir -Recurse -Force
}
$assetsDir = Join-Path $stagingDir "Assets"
New-Item -ItemType Directory -Path $assetsDir -Force | Out-Null
New-Item -ItemType Directory -Path $distDir -Force | Out-Null

# Stage stripped release executable (never .pdb, logs, or debug files)
Copy-Item -LiteralPath $exePath -Destination (Join-Path $stagingDir "CoralTeX.exe") -Force

# Generate Store tile & unplated taskbar/Start PNG assets from icon.png
Add-Type -AssemblyName System.Drawing
$masterIconPath = Join-Path $iconsDir "icon.png"
if (-not (Test-Path -LiteralPath $masterIconPath)) {
    throw "Master icon missing: '$masterIconPath'"
}
$masterImg = [System.Drawing.Image]::FromFile($masterIconPath)
try {
    # Store Logo
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "StoreLogo.scale-100.png") -CanvasWidth 50 -CanvasHeight 50
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "StoreLogo.scale-125.png") -CanvasWidth 63 -CanvasHeight 63
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "StoreLogo.scale-150.png") -CanvasWidth 75 -CanvasHeight 75
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "StoreLogo.scale-200.png") -CanvasWidth 100 -CanvasHeight 100

    # Square44x44 scaled plates + targetsize + unplated taskbar/Start variants (prevents OS accent color plate)
    foreach ($scalePair in @(@{s="100"; px=44}, @{s="125"; px=55}, @{s="150"; px=66}, @{s="200"; px=88}, @{s="400"; px=176})) {
        Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square44x44Logo.scale-$($scalePair.s).png") -CanvasWidth $scalePair.px -CanvasHeight $scalePair.px
    }
    foreach ($ts in @(16, 20, 24, 32, 40, 48, 64, 96, 256)) {
        Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square44x44Logo.targetsize-$ts.png") -CanvasWidth $ts -CanvasHeight $ts
        Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square44x44Logo.altform-unplated_targetsize-$ts.png") -CanvasWidth $ts -CanvasHeight $ts -InvertToWhite
        Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square44x44Logo.altform-lightunplated_targetsize-$ts.png") -CanvasWidth $ts -CanvasHeight $ts
    }

    # Tile logos
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square71x71Logo.scale-100.png") -CanvasWidth 71 -CanvasHeight 71
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square71x71Logo.scale-200.png") -CanvasWidth 142 -CanvasHeight 142
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square150x150Logo.scale-100.png") -CanvasWidth 150 -CanvasHeight 150 -DrawWidth 112 -DrawHeight 112
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square150x150Logo.scale-200.png") -CanvasWidth 300 -CanvasHeight 300 -DrawWidth 224 -DrawHeight 224
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Wide310x150Logo.scale-100.png") -CanvasWidth 310 -CanvasHeight 150 -DrawWidth 110 -DrawHeight 110
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Wide310x150Logo.scale-200.png") -CanvasWidth 620 -CanvasHeight 300 -DrawWidth 220 -DrawHeight 220
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square310x310Logo.scale-100.png") -CanvasWidth 310 -CanvasHeight 310 -DrawWidth 210 -DrawHeight 210
    Save-ResizedPng -SourceImage $masterImg -DestPath (Join-Path $assetsDir "Square310x310Logo.scale-200.png") -CanvasWidth 620 -CanvasHeight 620 -DrawWidth 420 -DrawHeight 420
} finally {
    $masterImg.Dispose()
}

# Generate clean AppxManifest.xml (UTF-8 without BOM)
$manifestXml = @"
<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:uap10="http://schemas.microsoft.com/appx/manifest/uap/windows10/10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap uap10 rescap">
  <Identity
    Name="$(Escape-Xml $IdentityName)"
    Publisher="$(Escape-Xml $Publisher)"
    Version="$(Escape-Xml $Version)"
    ProcessorArchitecture="$(Escape-Xml $Architecture)" />
  <Properties>
    <DisplayName>$(Escape-Xml $DisplayName)</DisplayName>
    <PublisherDisplayName>$(Escape-Xml $PublisherDisplayName)</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application
      Id="CoralTeX"
      Executable="CoralTeX.exe"
      uap10:RuntimeBehavior="packagedClassicApp"
      uap10:TrustLevel="mediumIL">
      <uap:VisualElements
        DisplayName="$(Escape-Xml $DisplayName)"
        Description="Offline-first LaTeX editor and compiler with instant live PDF preview and offline writing tools."
        BackgroundColor="#efeee9"
        Square150x150Logo="Assets\Square150x150Logo.png"
        Square44x44Logo="Assets\Square44x44Logo.png">
        <uap:DefaultTile
          Square71x71Logo="Assets\Square71x71Logo.png"
          Wide310x150Logo="Assets\Wide310x150Logo.png"
          Square310x310Logo="Assets\Square310x310Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"@

$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$manifestPath = Join-Path $stagingDir "AppxManifest.xml"
[System.IO.File]::WriteAllText($manifestPath, $manifestXml, $utf8NoBom)

Write-Host "[3/5] Indexing unplated and scaled assets into resources.pri with makepri.exe..."
$makePri = Resolve-SdkTool "makepri.exe"
$makeAppx = Resolve-SdkTool "makeappx.exe"
$priConfigPath = Join-Path $env:TEMP ("coral_priconfig_" + [Guid]::NewGuid().ToString("N") + ".xml")
try {
    & $makePri createconfig /cf $priConfigPath /dq en-US /pv 10.0.0 /o | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "makepri createconfig failed with exit code $LASTEXITCODE."
    }
    & $makePri new /pr $stagingDir /cf $priConfigPath /mn $manifestPath /of (Join-Path $stagingDir "resources.pri") /o | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "makepri new failed with exit code $LASTEXITCODE."
    }
} finally {
    if (Test-Path -LiteralPath $priConfigPath) {
        Remove-Item -LiteralPath $priConfigPath -Force
    }
}

Write-Host "[4/5] Packing unsigned Microsoft Store MSIX with makeappx.exe..."
if (Test-Path -LiteralPath $msixPath) {
    Remove-Item -LiteralPath $msixPath -Force
}
& $makeAppx pack /d $stagingDir /p $msixPath /o
if ($LASTEXITCODE -ne 0) {
    throw "makeappx pack failed with exit code $LASTEXITCODE."
}

Write-Host "[5/5] Verifying unpacked MSIX contents and executable hash..."
$verifyDir = Join-Path $env:TEMP ("coral_msix_verify_" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $verifyDir -Force | Out-Null
try {
    & $makeAppx unpack /p $msixPath /d $verifyDir /o | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "makeappx unpack failed with exit code $LASTEXITCODE."
    }

    $sourceExeHash = (Get-FileHash -LiteralPath $exePath -Algorithm SHA256).Hash.ToLowerInvariant()
    $unpackedExePath = Join-Path $verifyDir "CoralTeX.exe"
    $unpackedExeHash = (Get-FileHash -LiteralPath $unpackedExePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($sourceExeHash -ne $unpackedExeHash) {
        throw "SHA-256 mismatch between staged CoralTeX.exe and unpacked MSIX binary."
    }

    $msixHash = (Get-FileHash -LiteralPath $msixPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $msixSizeMb = [math]::Round((Get-Item -LiteralPath $msixPath).Length / 1MB, 2)
    $signature = Get-AuthenticodeSignature -LiteralPath $msixPath

    $receipt = [ordered]@{
        generatedAt = (Get-Date).ToString("o")
        identityName = $IdentityName
        publisher = $Publisher
        publisherDisplayName = $PublisherDisplayName
        displayName = $DisplayName
        version = $Version
        architecture = $Architecture
        packagePath = $msixPath
        packageSizeMB = $msixSizeMb
        packageSha256 = $msixHash
        executableSha256 = $unpackedExeHash
        signatureStatus = [string]$signature.Status
        makeAppxPath = $makeAppx
    }
    [System.IO.File]::WriteAllText($receiptPath, ($receipt | ConvertTo-Json -Depth 6), $utf8NoBom)
    Write-Host "MSIX packaged and verified successfully: $msixPath ($msixSizeMb MB)"
} finally {
    if (Test-Path -LiteralPath $verifyDir) {
        Remove-Item -LiteralPath $verifyDir -Recurse -Force
    }
}
