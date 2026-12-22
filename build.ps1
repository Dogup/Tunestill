# Builds Tunestill.exe and packs the release ZIP into .\release.
#   .\build.ps1                       downloads uBlock Origin Lite and checks it
#   .\build.ps1 -Blocker <zip>        uses a copy you already have (checked the same way)
#   .\build.ps1 -Target <folder>      builds somewhere else than .\target
param([string]$Target = (Join-Path $PSScriptRoot 'target'), [string]$Blocker = '')
$ErrorActionPreference = 'Stop'

# The ad blocker shipped in the ZIP. Change both lines together.
$ubolVersion = '2026.1218.1630'
$ubolHash = '2d2e82a714af645f79a7701dc145f4a0bbf75f966df007bc3830b123f62b14c7'

$triple = 'x86_64-pc-windows-msvc'
$version = [regex]::Match((Get-Content (Join-Path $PSScriptRoot 'Cargo.toml') -Raw), '(?m)^version = "(.+)"').Groups[1].Value
$out = Join-Path $PSScriptRoot 'release'
$pack = Join-Path $out 'Tunestill'
$zip = Join-Path $out "Tunestill-$version-Windows-x64.zip"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory $pack | Out-Null

# crt-static: runs without the Visual C++ package. remap: no folder names of this computer in the program.
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
$env:CARGO_ENCODED_RUSTFLAGS = @('-Ctarget-feature=+crt-static', "--remap-path-prefix=$cargoHome=cargo", "--remap-path-prefix=$PSScriptRoot=tunestill") -join [char]0x1f
Push-Location $PSScriptRoot
try {
    cargo build --release --locked --target $triple --target-dir $Target
    if ($LASTEXITCODE) { throw 'cargo build failed' }
    $crates = cargo metadata --format-version 1 --locked --filter-platform $triple | ConvertFrom-Json
    if ($LASTEXITCODE) { throw 'cargo metadata failed' }
} finally {
    Pop-Location
    Remove-Item Env:CARGO_ENCODED_RUSTFLAGS
}
Copy-Item (Join-Path $Target "$triple\release\tunestill.exe") (Join-Path $pack 'Tunestill.exe')
Copy-Item (Join-Path $PSScriptRoot 'LICENSE') (Join-Path $pack 'LICENSE.txt')

# Licences of the libraries inside Tunestill.exe.
$used = @{}; $crates.resolve.nodes | ForEach-Object { $used[$_.id] = $true }
$text = New-Object Text.StringBuilder
[void]$text.AppendLine("Tunestill.exe contains these open source libraries. uBlock Origin Lite in 'extensions\ubol' is a separate program under GPL-3.0;`r`nits licence is in that folder and its source is at https://github.com/uBlockOrigin/uBOL-home/tree/$ubolVersion`r`n")
foreach ($c in $crates.packages | Where-Object { $used[$_.id] -and $_.name -ne 'tunestill' } | Sort-Object name, version) {
    [void]$text.AppendLine("==== $($c.name) $($c.version) - $($c.license) - $($c.repository)")
    Get-ChildItem (Split-Path $c.manifest_path) -File | Where-Object { $_.Name -match '^(LICEN[CS]E|COPYING|NOTICE|UNLICENSE)' } | ForEach-Object {
        [void]$text.AppendLine("`r`n$([IO.File]::ReadAllText($_.FullName).Trim())`r`n")
    }
}
[IO.File]::WriteAllText((Join-Path $pack 'THIRD-PARTY.txt'), $text.ToString())

if (-not $Blocker) {
    $Blocker = Join-Path $out 'ubol.zip'
    [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
    (New-Object Net.WebClient).DownloadFile("https://github.com/uBlockOrigin/uBOL-home/releases/download/$ubolVersion/uBOLite_$ubolVersion.chromium.zip", $Blocker)
}
if ((Get-FileHash $Blocker -Algorithm SHA256).Hash -ne $ubolHash) { throw "$Blocker is not uBlock Origin Lite $ubolVersion" }
$ubol = Join-Path $pack 'extensions\ubol'
New-Item -ItemType Directory $ubol | Out-Null
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'
& $tar -xf $Blocker -C $ubol
if ($LASTEXITCODE -or -not (Test-Path (Join-Path $ubol 'manifest.json'))) { throw 'uBlock Origin Lite could not be unpacked' }

& $tar -a -cf $zip -C $pack Tunestill.exe LICENSE.txt THIRD-PARTY.txt extensions
if ($LASTEXITCODE) { throw 'the ZIP could not be written' }
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$zip.sha256", "$hash  $(Split-Path $zip -Leaf)`n")
"$zip`n$hash"
