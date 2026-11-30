$ErrorActionPreference = "Stop"

$p = Get-CimInstance Win32_Process -Filter "name='Prismux.exe'" |
  Where-Object { $_.CommandLine -match '--port \d+' } |
  Select-Object -First 1
if (-not $p) {
  Write-Error "Prismux daemon is not running."
  exit 1
}

$portMatch = [regex]::Match($p.CommandLine, '--port (\d+)')
$tokenMatch = [regex]::Match($p.CommandLine, '--auth-token (\S+)')
if (-not $portMatch.Success -or -not $tokenMatch.Success) {
  Write-Error "Could not read daemon port or auth token from the process command line."
  exit 1
}

$tokenFile = Join-Path $env:TEMP "prismux-daemon-token.txt"
[IO.File]::WriteAllText($tokenFile, $tokenMatch.Groups[1].Value)
$env:PRISMUX_DAEMON_PORT = $portMatch.Groups[1].Value
$env:PRISMUX_DAEMON_TOKEN_FILE = $tokenFile

node (Join-Path $PSScriptRoot "install.mjs")
