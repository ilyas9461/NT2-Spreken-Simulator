$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$outputDirectory = Join-Path $projectRoot "release\portable-$timestamp"
$applicationDirectory = Join-Path $outputDirectory 'win-unpacked'
$archivePath = Join-Path $projectRoot "release\NT2-Spreken-Simulator-portable-win-x64-$timestamp.zip"
$backendDirectory = Join-Path $projectRoot '.portable-build'
$backendBundle = Join-Path $backendDirectory 'backend.cjs'

Push-Location $projectRoot
try {
  $nodeVersionText = (& node --version).Trim().TrimStart('v')
  if ($LASTEXITCODE -ne 0) {
    throw 'Node.js is niet gevonden. Installeer Node.js 22.12 of hoger op de bouwcomputer.'
  }
  $nodeVersion = [version]$nodeVersionText
  if ($nodeVersion -lt [version]'22.12.0') {
    throw "Node.js 22.12 of hoger is vereist voor Electron. Gevonden: $nodeVersionText"
  }

  Write-Host 'Dependencies controleren en installeren met npm install...'
  & npm.cmd install
  if ($LASTEXITCODE -ne 0) {
    throw 'npm install is mislukt.'
  }

  Write-Host 'Webapp bouwen...'
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) {
    throw 'De Vite-build is mislukt.'
  }

  New-Item -ItemType Directory -Force -Path $backendDirectory | Out-Null
  Write-Host 'Lokale API-backend voor Electron bundelen...'
  & (Join-Path $projectRoot 'node_modules\.bin\esbuild.cmd') `
    (Join-Path $projectRoot 'server\apiPlugin.ts') `
    --bundle --platform=node --format=cjs `
    "--outfile=$backendBundle"
  if ($LASTEXITCODE -ne 0) {
    throw 'De Electron-backend kon niet worden gebundeld.'
  }

  Write-Host 'Windows x64 Electron-app verpakken...'
  & (Join-Path $projectRoot 'node_modules\.bin\electron-builder.cmd') `
    --dir --win --x64 "-c.directories.output=$outputDirectory"
  if ($LASTEXITCODE -ne 0) {
    throw 'Electron packaging is mislukt.'
  }

  if (!(Test-Path (Join-Path $applicationDirectory 'NT2 Spreken Simulator.exe'))) {
    throw "De portable executable is niet gevonden in $applicationDirectory"
  }
  if (Test-Path (Join-Path $outputDirectory '.env.local')) {
    throw '.env.local mag niet in de portable build-output staan.'
  }

  Compress-Archive `
    -Path (Join-Path $applicationDirectory '*') `
    -DestinationPath $archivePath `
    -CompressionLevel Optimal

  Write-Host ''
  Write-Host "Portable pakket gemaakt: $archivePath"
  Write-Host 'Pak de ZIP uit in een schrijfbare map en start NT2 Spreken Simulator.exe.'
  Write-Host 'Maak indien nodig .env.local naast de EXE; dit bestand wordt niet in de ZIP opgenomen.'
}
finally {
  Pop-Location
  if (Test-Path -LiteralPath $backendBundle) {
    Remove-Item -LiteralPath $backendBundle -Force
  }
  if (
    (Test-Path -LiteralPath $backendDirectory) -and
    !(Get-ChildItem -LiteralPath $backendDirectory -Force | Select-Object -First 1)
  ) {
    Remove-Item -LiteralPath $backendDirectory -Force
  }
}
