# reset-pristine.ps1 — initialize local SupraHub deployment to pristine condition.
# Anyone deploying locally, from any directory:  .\scripts\docker\reset-pristine.ps1
# Removes containers + volumes (all local data), pulls latest main,
# rebuilds, waits for health. Migrations: CDO Drizzle Kit path only,
# applied by the container entrypoint on the fresh database.
# No legacy adoption, no convergence, no custom migration logic.
param(
  [int]$Port = 8787,
  [switch]$SkipPull,
  [switch]$Yes
)
$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $RepoRoot
if (-not (Test-Path 'docker-compose.yml')) { throw 'docker-compose.yml not found; run from the cfagent repo.' }
if (-not $Yes) {
  $a = Read-Host 'This deletes ALL local SupraHub data (containers + volumes). Type YES to continue'
  if ($a -ne 'YES') { Write-Host 'Aborted.'; exit 1 }
}
Write-Host '==> Stopping compose and removing containers + volumes'
docker compose down -v --remove-orphans
# Force-remove stragglers that hold volumes (the volume-in-use failure).
foreach ($c in @('suprahub-miniflare','suprahub-ollama')) {
  docker rm -f $c 2>$null | Out-Null
}
docker compose down -v --remove-orphans
if (-not $SkipPull) {
  $dirty = git status --porcelain
  if ($dirty) { Write-Warning 'Working tree dirty; skipping git pull.' }
  else {
    Write-Host '==> Pulling latest main (fast-forward only)'
    git checkout main
    git pull --ff-only
  }
}
Write-Host '==> Building and starting pristine deployment'
docker compose up -d --build
Write-Host "==> Waiting for health on http://localhost:$Port/api/v2/health"
$deadline = (Get-Date).AddMinutes(10)
while ((Get-Date) -lt $deadline) {
  try {
    $r = Invoke-WebRequest -Uri "http://localhost:$Port/api/v2/health" -TimeoutSec 5 -UseBasicParsing
    if ($r.StatusCode -eq 200) {
      Write-Host "Healthy: $($r.Content)"
      Write-Host "Pristine deployment ready: http://localhost:$Port/"
      exit 0
    }
  } catch { Start-Sleep -Seconds 5 }
}
Write-Error 'Health check timed out. Inspect: docker compose logs suprahub'
exit 1
