<#
.SYNOPSIS
    BegiBerde — Installateur PowerShell du raccourci Bureau Windows (Google Chrome --app)
.EXAMPLE
    .\scripts\installer_bureau.ps1 -Url "https://thierrymarteau.github.io/begiberde-ops/"
#>
param(
    [string]$Url = "https://thierrymarteau1973-afk.github.io/begiberde-ops/",
    [switch]$Local
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$IconPath = Join-Path $RootDir "assets\icon.ico"
$Desktop = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $Desktop "BegiBerde.lnk"

$ChromeCandidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
)
$ChromeExe = $ChromeCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $ChromeExe) {
    throw "Google Chrome (chrome.exe) est introuvable sur ce poste."
}

if ($Local) {
    $IndexPath = (Join-Path $RootDir "index.html") -replace "\\", "/"
    $TargetUrl = "file:///$IndexPath?owner_desktop=1"
} else {
    $Sep = if ($Url -match "\?") { "&" } else { "?" }
    $TargetUrl = if ($Url -match "owner_desktop=") { $Url } else { "$Url${Sep}owner_desktop=1" }
}

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $ChromeExe
$Shortcut.Arguments = "--app=`"$TargetUrl`" --window-size=1440,900"
$Shortcut.WorkingDirectory = $RootDir
if (Test-Path $IconPath) {
    $Shortcut.IconLocation = "$IconPath,0"
}
$Shortcut.Description = "BegiBerde — Plateforme PWA de veille écologique et anticipative (OSINT)"
$Shortcut.Save()

Write-Host "[BegiBerde] Raccourci créé : $ShortcutPath" -ForegroundColor Green
Write-Host "[BegiBerde] Cible : $TargetUrl" -ForegroundColor Cyan
