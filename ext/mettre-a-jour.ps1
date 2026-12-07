# Grab3D — met à jour l'extension depuis GitHub (https://github.com/ahauss51-hash/grab3d)
$ErrorActionPreference = 'Stop'
$dest = $PSScriptRoot
$temp = (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName  # chemin long (évite AHAUSS~1)
$zip  = Join-Path $temp 'grab3d-main.zip'
$tmp  = Join-Path $temp 'grab3d-maj'
try {
  Write-Host 'Téléchargement de la dernière version de Grab3D…'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest 'https://github.com/ahauss51-hash/grab3d/archive/refs/heads/main.zip' -OutFile $zip -UseBasicParsing
  if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
  Expand-Archive $zip $tmp -Force
  $src = Join-Path $tmp 'grab3d-main\ext'
  if (-not (Test-Path (Join-Path $src 'manifest.json'))) { throw "Archive inattendue : dossier ext introuvable." }
  $old = (Get-Content (Join-Path $dest 'manifest.json') -Raw | ConvertFrom-Json).version
  robocopy $src $dest /E /XF mettre-a-jour.bat /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "La copie des fichiers a échoué (code $LASTEXITCODE)." }
  $new = (Get-Content (Join-Path $dest 'manifest.json') -Raw | ConvertFrom-Json).version
  Write-Host ''
  if ($old -eq $new) { Write-Host "Grab3D est déjà à jour (version $new)." -ForegroundColor Green }
  else { Write-Host "Grab3D mis à jour : $old -> $new" -ForegroundColor Green }
  Write-Host "Clique maintenant sur « Recharger l'extension » dans la fenêtre Grab3D."
} catch {
  Write-Host ''
  Write-Host "Erreur : $($_.Exception.Message)" -ForegroundColor Red
} finally {
  foreach ($p in @($zip, $tmp)) {
    try { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction Stop } } catch { }
  }
}
