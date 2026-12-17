# Copies the files listed in catalog.json from a source folder into ./files
# (matched by file size, so no Unicode file names are needed here).
# Usage: powershell -ExecutionPolicy Bypass -File import-files.ps1 -Source "E:\Admin\<folder>"
param([Parameter(Mandatory = $true)][string]$Source)
$root = $PSScriptRoot
$catalog = Get-Content -LiteralPath (Join-Path $root "catalog.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$dest = Join-Path $root "files"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$all = Get-ChildItem -LiteralPath $Source -Recurse -File
foreach ($item in $catalog) {
  $match = $all | Where-Object { $_.Length -eq $item.size } | Select-Object -First 1
  if ($match) {
    Copy-Item -LiteralPath $match.FullName -Destination (Join-Path $dest $item.file) -Force
    Write-Host "OK      $($item.file)"
  } else {
    Write-Host "MISSING $($item.file) (size $($item.size))"
  }
}
