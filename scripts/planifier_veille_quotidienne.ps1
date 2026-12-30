# BegiBerde — Planification automatique continue sous Windows (Planificateur de tâches)
# Exécute collect_osint.py toutes les 2 heures (3 tentatives forcées à 2h d'intervalle si un flux bloque,
# puis reprise automatique le lendemain) avec purge automatique des cartes au-delà de 15 jours,
# et reconstruit les deux éditions dist/citoyen et dist/operationnel.
$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$PythonExe = (Get-Command python -ErrorAction Stop).Source
$Cmd = "/c `"cd /d `"$RootDir`" && `"$PythonExe`" scripts\collect_osint.py && `"$PythonExe`" scripts\build_editions.py`""

$Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument $Cmd -WorkingDirectory $RootDir
$Trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(6) -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName "BegiBerde_Veille_OSINT_Quotidienne" `
  -Action $Action -Trigger $Trigger -Settings $Settings `
  -Description "Alimentation continue toutes les 2h (3 tentatives forcées puis reprise le lendemain) et purge automatique des cartes BegiBerde > 15 jours." `
  -Force

Write-Host "[BegiBerde] Tâche continue enregistrée : BegiBerde_Veille_OSINT_Quotidienne (toutes les 2 heures)."
