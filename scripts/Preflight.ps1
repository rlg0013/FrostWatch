# Offline checks only. No AWS calls, uploads or resource changes.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$template = Get-Content -Raw -LiteralPath (Join-Path $root 'infrastructure/cloud.yaml')
$origin = 'http://127.0.0.1:5173'
$pattern = [regex]::Match($template, "(?s)WebOrigin:.*?AllowedPattern: '([^']+)'").Groups[1].Value
if (!$pattern -or $origin -cnotmatch $pattern -or 'http://example.com' -cmatch $pattern -or
    'http://127.0.0.1:5173.example.com' -cmatch $pattern -or 'https://example.com' -cnotmatch $pattern) {
    throw 'Unexpected dashboard origin policy'
}
if ($template -notmatch '(?m)^\s+State: DISABLED\s*$' -or $template -match 'State: ENABLED' -or
    $template -notmatch 'BillingMode: PAY_PER_REQUEST') { throw 'Review schedule and database settings' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $root 'backend/dist/cloud.zip'))
try {
    if ($zip.Entries.Count -ne 1 -or $zip.Entries[0].FullName -cne 'bootstrap' -or
        !(($zip.Entries[0].ExternalAttributes -shr 16) -band 64)) { throw 'Rebuild cloud.zip with Package.ps1' }
} finally { $zip.Dispose() }
$path = Join-Path $env:LOCALAPPDATA 'FrostWatch/operator-sydney.local'
$secure = Get-Content -Raw -LiteralPath $path | ConvertTo-SecureString
if ($secure.Length -ne 64) { throw 'Check the local encrypted operator token' }
Write-Output "Offline checks passed for frostwatch-demo in ap-southeast-2. Dashboard origin $origin. Scheduler disabled."
