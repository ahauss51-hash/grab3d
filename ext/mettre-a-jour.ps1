# Grab3D — met à jour l'extension depuis GitHub (https://github.com/ahauss51-hash/grab3d)
# Travaille dans un sous-dossier de l'extension (évite le dossier TEMP de Windows et ses chemins courts type AHAUSS~1).
$ErrorActionPreference = 'Stop'
$dest = $PSScriptRoot
$work = Join-Path $dest 'maj-temp'
$zip  = Join-Path $work 'grab3d-main.zip'
$tmp  = Join-Path $work 'extrait'
function Nettoyer { if (Test-Path -LiteralPath $work) { try { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction Stop } catch { } } }
try {
  Write-Host 'Téléchargement de la dernière version de Grab3D…'
  Nettoyer
  New-Item -ItemType Directory -Path $work -Force | Out-Null
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest 'https://github.com/ahauss51-hash/grab3d/archive/refs/heads/main.zip' -OutFile $zip -UseBasicParsing
  Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force
  $src = Join-Path $tmp 'grab3d-main\ext'
  if (-not (Test-Path -LiteralPath (Join-Path $src 'manifest.json'))) { throw "Archive inattendue : dossier ext introuvable." }
  $old = (Get-Content -LiteralPath (Join-Path $dest 'manifest.json') -Raw | ConvertFrom-Json).version
  robocopy $src $dest /E /XF mettre-a-jour.bat /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "La copie des fichiers a échoué (code $LASTEXITCODE)." }
  $new = (Get-Content -LiteralPath (Join-Path $dest 'manifest.json') -Raw | ConvertFrom-Json).version
  Write-Host ''
  if ($old -eq $new) { Write-Host "Grab3D est déjà à jour (version $new)." -ForegroundColor Green }
  else { Write-Host "Grab3D mis à jour : $old -> $new" -ForegroundColor Green }
  Write-Host "Clique maintenant sur « Recharger l'extension » dans la fenêtre Grab3D."
} catch {
  Write-Host ''
  Write-Host "Erreur : $($_.Exception.Message)" -ForegroundColor Red
} finally {
  Nettoyer
}
