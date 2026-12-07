param([switch]$Stop)

$ErrorActionPreference = 'Stop'
$runtime = Join-Path $PSScriptRoot 'StudioServer.exe'
$data = Join-Path $env:LOCALAPPDATA 'Studio\Dati'
$config = Join-Path $env:LOCALAPPDATA 'Studio\studio.env'

function Get-StudioProcess {
    Get-Process -Name StudioServer -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -eq $runtime }
}

if ($Stop) {
    try {
        Get-StudioProcess | ForEach-Object {
            Stop-Process -Id $_.Id -ErrorAction Stop
            $_.WaitForExit()
        }
        exit 0
    } catch { exit 1 }
}

function Show-Error([string]$message) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($message, 'Studio',
        [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Error)
}

function Get-StudioUrl {
    if (-not (Get-StudioProcess)) { return }
    $portFile = Join-Path $data 'studio-port.txt'
    if (-not (Test-Path $portFile)) { return }
    $port = (Get-Content $portFile -Raw).Trim()
    if ($port -notmatch '^\d{1,5}$') { return }
    $url = "http://127.0.0.1:$port"
    try {
        $ready = Invoke-RestMethod -Uri "$url/studio-health" -TimeoutSec 1
        if ($ready.app -eq 'studio-odontoiatrico' -and $ready.ready) { return $url }
    } catch { return }
}

$lock = New-Object System.Threading.Mutex($false, 'Local\StudioOdontoiatricoAvvio')
$acquired = $false
try {
    try { $acquired = $lock.WaitOne(12000) }
    catch [System.Threading.AbandonedMutexException] { $acquired = $true }
    if (-not $acquired) { throw 'Un altro avvio di Studio risulta in corso.' }
    [void](New-Item -ItemType Directory -Force -Path $data)
    if (-not (Get-StudioProcess)) {
        Remove-Item (Join-Path $data 'studio-port.txt') -ErrorAction SilentlyContinue
        $env:STUDIO_DATA = $data
        $env:STUDIO_CONFIG = $config
        $env:STUDIO_DESKTOP = '1'
        Start-Process -FilePath $runtime -ArgumentList 'app\index.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $data 'studio-output.log') `
            -RedirectStandardError (Join-Path $data 'studio-error.log')
    }
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        $url = Get-StudioUrl
        if ($url) { Start-Process $url; exit 0 }
        Start-Sleep -Milliseconds 250
    }
    Show-Error "Il server locale non risponde. Consulta il file studio-error.log in $data."
} catch {
    Show-Error ('Impossibile avviare Studio. Consulta studio-error.log in ' + $data)
} finally {
    if ($acquired) { $lock.ReleaseMutex() }
    $lock.Dispose()
}
exit 1
