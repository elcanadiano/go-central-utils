# Collect songs.dta files from Rock Band 1 and Rock Band 3 USRDIR pack
# folders under an RPCS3 dev_hdd0 directory into numbered copies in the
# target directory (songs 1.dta, songs 2.dta, ...).
#
# Usage: .\scripts\powershell\copy-songs-dta.ps1 <dev_hdd0> <target-dir>

param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$DevHdd0,

    [Parameter(Mandatory = $true, Position = 1)]
    [string]$TargetDir
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $DevHdd0 -PathType Container)) {
    Write-Error "dev_hdd0 directory does not exist: $DevHdd0"
}

if (-not (Test-Path -LiteralPath $TargetDir -PathType Container)) {
    Write-Error "Target directory does not exist: $TargetDir"
}

$DevHdd0 = (Resolve-Path -LiteralPath $DevHdd0).Path
$TargetDir = (Resolve-Path -LiteralPath $TargetDir).Path

$gameIds = @("BLUS30050", "BLUS30463")
$usrdirs = @()
foreach ($gameId in $gameIds) {
    $usrdir = Join-Path $DevHdd0 (Join-Path "game" (Join-Path $gameId "USRDIR"))
    if (Test-Path -LiteralPath $usrdir -PathType Container) {
        $usrdirs += $usrdir
        Write-Host "Found USRDIR: $usrdir"
    }
    else {
        Write-Host "USRDIR not found, skipping: $usrdir"
    }
}

if ($usrdirs.Count -eq 0) {
    Write-Error "No Rock Band USRDIR found under $(Join-Path $DevHdd0 'game') (looked for BLUS30050 and BLUS30463)."
}

$existing = @(
    Get-ChildItem -LiteralPath $TargetDir -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^songs \d+\.dta$' }
)

if ($existing.Count -gt 0) {
    Write-Host "The following files in the target directory will be deleted:"
    foreach ($file in $existing) {
        Write-Host "  $($file.Name)"
    }
    Write-Host ""
    $answer = Read-Host "Delete these files and continue? [y/N]"
    if ($answer -notmatch '^[Yy]([Ee][Ss])?$') {
        Write-Host "Aborted."
        exit 1
    }
    $existing | Remove-Item
    Write-Host "Deleted $($existing.Count) file(s)."
}
else {
    Write-Host "No existing 'songs N.dta' files in the target directory."
}

$count = 0
$copied = 0
$skipped = 0

foreach ($usrdir in $usrdirs) {
    $gameId = Split-Path -Leaf (Split-Path -Parent $usrdir)
    $dirs = @(
        Get-ChildItem -LiteralPath $usrdir -Directory |
            Sort-Object -Property Name
    )

    foreach ($dir in $dirs) {
        $songsDir = Join-Path $dir.FullName "songs"
        $songsDta = Join-Path $songsDir "songs.dta"

        if (-not (Test-Path -LiteralPath $songsDir -PathType Container)) {
            $skipped++
            continue
        }

        if (-not (Test-Path -LiteralPath $songsDta -PathType Leaf)) {
            Write-Host "Skipping $gameId/$($dir.Name): songs/ exists but songs.dta is missing."
            $skipped++
            continue
        }

        $count++
        $dest = Join-Path $TargetDir "songs $count.dta"
        Copy-Item -LiteralPath $songsDta -Destination $dest
        Write-Host "Copied $gameId/$($dir.Name)/songs/songs.dta -> songs $count.dta"
        $copied++
    }
}

$skippedLabel = if ($skipped -eq 1) { "directory" } else { "directories" }
Write-Host ""
Write-Host "Done. Copied $copied file(s), skipped $skipped $skippedLabel."
