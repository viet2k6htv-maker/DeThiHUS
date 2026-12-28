# Copies every file from a source folder into ./files with ASCII names and appends entries to catalog.json.
# Subject = first-level folder name. Prints only a short summary.
# Usage: powershell -ExecutionPolicy Bypass -File add-folder.ps1 -Source "E:\path\to\folder" [-Tag "text"]
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [string]$Tag = ""
)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$dest = Join-Path $root "files"
$catPath = Join-Path $root "catalog.json"
New-Item -ItemType Directory -Force -Path $dest | Out-Null

function Slug([string]$s) {
  $n = $s.Normalize([Text.NormalizationForm]::FormD)
  $sb = New-Object Text.StringBuilder
  foreach ($c in $n.ToCharArray()) {
    if ([Globalization.CharUnicodeInfo]::GetUnicodeCategory($c) -ne [Globalization.UnicodeCategory]::NonSpacingMark) { [void]$sb.Append($c) }
  }
  $a = $sb.ToString() -replace 'đ', 'd' -replace 'Đ', 'D'
  $a = ($a.ToLower() -replace '[^a-z0-9]+', '-').Trim('-')
  if ($a.Length -gt 60) { $a = $a.Substring(0, 60).Trim('-') }
  return $a
}

function Guess-Type([string]$name) {
  $n = $name.ToLower()
  if ($n -match 'đề cương|de cuong|syllabus') { return "Outline" }
  if ($n -match 'giữa kỳ|giữa kì|giua ky|\bgk\b|midterm') { return "Midterm" }
  if ($n -match 'cuối kỳ|cuối kì|cuoi ky|\bck\b|final') { return "Final" }
  if ($n -match 'kiểm tra|quiz') { return "Quiz" }
  return "Practice"
}

$catalog = @()
if (Test-Path $catPath) {
  $catalog = @((Get-Content -LiteralPath $catPath -Raw -Encoding UTF8 | ConvertFrom-Json) | ForEach-Object { $_ })
}
$used = @{}
foreach ($c in $catalog) { $used[$c.file] = $true }

$allowed = @(".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".png", ".jpg", ".jpeg", ".zip")
$src = (Resolve-Path -LiteralPath $Source).Path.TrimEnd('\')
$files = Get-ChildItem -LiteralPath $src -Recurse -File | Where-Object { $allowed -contains $_.Extension.ToLower() }
$added = 0; $skipped = 0; $bytes = 0
$now = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

foreach ($f in $files) {
  if ($f.Length -gt 95MB) { $skipped++; continue }
  $rel = $f.FullName.Substring($src.Length).TrimStart('\')
  $parts = $rel.Split('\')
  $subject = if ($parts.Count -gt 1) { $parts[0] } else { "Chưa phân loại" }
  $base = [IO.Path]::GetFileNameWithoutExtension($f.Name)
  $ext = $f.Extension.ToLower()
  $slug = (Slug "$subject-$base"); if (-not $slug) { $slug = "file" }
  $name = "$slug$ext"; $i = 2
  while ($used.ContainsKey($name)) { $name = "$slug-$i$ext"; $i++ }
  $used[$name] = $true
  Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $dest $name) -Force
  $desc = if ($parts.Count -gt 2) { ($parts[1..($parts.Count - 2)] -join " / ") } else { "" }
  if ($Tag) { $desc = (@($Tag, $desc) | Where-Object { $_ }) -join " · " }
  $catalog += [pscustomobject][ordered]@{
    file = $name; size = $f.Length; title = $base; subject_code = $subject
    exam_type = (Guess-Type "$rel"); semester = ""; year = ""; description = $desc; added = $now
  }
  $added++; $bytes += $f.Length
}

$json = ConvertTo-Json -InputObject @($catalog) -Depth 5
[IO.File]::WriteAllText($catPath, $json, (New-Object Text.UTF8Encoding($false)))
"added: $added  skipped(>95MB): $skipped  MB: $([math]::Round($bytes/1MB,1))  catalog total: $($catalog.Count)"
