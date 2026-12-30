# BegiBerde — Configuration automatique d'Ollama (Llama 3) pour Chrome & GitHub Pages
# 1. Autorise les requêtes CORS locales du navigateur vers Ollama (OLLAMA_ORIGINS=*)
# 2. Vérifie que le modèle llama3 est présent (le télécharge sinon)
# 3. Redémarre Ollama proprement avec la nouvelle configuration.
$ErrorActionPreference = "Stop"

Write-Host "[BegiBerde] Configuration de OLLAMA_ORIGINS=* pour l'utilisateur courant..."
[Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "*", "User")
$env:OLLAMA_ORIGINS = "*"

# Redémarrer Ollama si déjà actif pour qu'il prenne en compte OLLAMA_ORIGINS=*
$procs = Get-Process -Name "ollama*" -ErrorAction SilentlyContinue
if ($procs) {
  Write-Host "[BegiBerde] Redémarrage d'Ollama pour appliquer l'autorisation navigateur..."
  $procs | Stop-Process -Force
  Start-Sleep -Seconds 2
}

Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden
Start-Sleep -Seconds 3

$models = & ollama list 2>&1 | Out-String
Write-Host $models
if ($models -notmatch "llama3") {
  Write-Host "[BegiBerde] Téléchargement du modèle llama3..."
  & ollama pull llama3
} else {
  Write-Host "[BegiBerde] Modèle Llama 3 déjà disponible localement."
}

Write-Host "[BegiBerde] Ollama prêt sur http://127.0.0.1:11434 pour la rédaction des rapports et newsletters."
