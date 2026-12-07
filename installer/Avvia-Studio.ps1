param([switch]$Stop, [switch]$Choose)

$ErrorActionPreference = 'Stop'
$runtime = Join-Path $PSScriptRoot 'StudioServer.exe'
$homePath = Join-Path $env:LOCALAPPDATA 'Studio'
$defaultData = Join-Path $homePath 'Dati'
$defaultDb = Join-Path $defaultData 'studio.sqlite'
$config = Join-Path $homePath 'studio.env'
$recentPath = Join-Path $homePath 'database-recenti.json'
$activePath = Join-Path $homePath 'database-attivo.json'
$browserProfile = Join-Path $homePath 'BrowserApp'

function Read-Json([string]$path) {
    if (Test-Path -LiteralPath $path) {
        try { return Get-Content -LiteralPath $path -Raw | ConvertFrom-Json }
        catch { return }
    }
}

function Get-StudioProcess {
    Get-Process -Name StudioServer -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -eq $runtime }
}

function Stop-Studio {
    $running = @(Get-StudioProcess)
    if (-not $running.Count) { return }
    $active = Read-Json $activePath
    if ($active -and $active.work -and (Test-Path -LiteralPath $active.work)) {
        [IO.File]::WriteAllText((Join-Path $active.work 'studio-stop.txt'), 'stop')
    }
    foreach ($process in $running) {
        if (-not $active -or -not $process.WaitForExit(6000)) {
            if (-not $process.HasExited) { Stop-Process -Id $process.Id -ErrorAction Stop }
            $process.WaitForExit()
        }
    }
    Remove-Item -LiteralPath $activePath -ErrorAction SilentlyContinue
}

function Show-Error([string]$message) {
    [void][System.Windows.Forms.MessageBox]::Show($message, 'Studio',
        [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Error)
}

function Select-Database([string[]]$paths) {
    $dialog = [System.Windows.Forms.Form]::new()
    $dialog.Text = 'Studio - Scegli database'
    $dialog.StartPosition = 'CenterScreen'
    $dialog.ClientSize = [Drawing.Size]::new(570, 190)
    $dialog.FormBorderStyle = 'FixedDialog'
    $dialog.MaximizeBox = $false
    $dialog.MinimizeBox = $false
    $dialog.AutoScaleMode = 'Dpi'

    $label = [System.Windows.Forms.Label]::new()
    $label.Text = 'Apri un database recente oppure seleziona un altro file.'
    $label.SetBounds(18, 18, 530, 22)
    $dialog.Controls.Add($label)

    $combo = [System.Windows.Forms.ComboBox]::new()
    $combo.DropDownStyle = 'DropDownList'
    $combo.SetBounds(18, 48, 534, 30)
    foreach ($path in $paths) { [void]$combo.Items.Add($path) }
    $combo.SelectedIndex = 0
    $dialog.Controls.Add($combo)

    $open = [System.Windows.Forms.Button]::new()
    $open.Text = 'Apri selezionato'
    $open.SetBounds(416, 100, 136, 34)
    $open.Add_Click({ $dialog.Tag = [string]$combo.SelectedItem; $dialog.DialogResult = 'OK' })
    $dialog.Controls.Add($open)
    $dialog.AcceptButton = $open

    $browse = [System.Windows.Forms.Button]::new()
    $browse.Text = 'Scegli file...'
    $browse.SetBounds(18, 100, 112, 34)
    $browse.Add_Click({
        $file = [System.Windows.Forms.OpenFileDialog]::new()
        try {
            $file.Filter = 'Database SQLite (*.sqlite;*.sqlite3;*.db)|*.sqlite;*.sqlite3;*.db|Tutti i file (*.*)|*.*'
            if ($file.ShowDialog($dialog) -eq 'OK') { $dialog.Tag = $file.FileName; $dialog.DialogResult = 'OK' }
        } finally { $file.Dispose() }
    })
    $dialog.Controls.Add($browse)

    $create = [System.Windows.Forms.Button]::new()
    $create.Text = 'Nuovo database...'
    $create.SetBounds(137, 100, 144, 34)
    $create.Add_Click({
        $file = [System.Windows.Forms.SaveFileDialog]::new()
        try {
            $file.Filter = 'Database Studio (*.sqlite)|*.sqlite'
            $file.DefaultExt = 'sqlite'
            $file.AddExtension = $true
            $file.OverwritePrompt = $false
            $file.InitialDirectory = $defaultData
            if ($file.ShowDialog($dialog) -eq 'OK') {
                if (Test-Path -LiteralPath $file.FileName) { Show-Error 'Il file esiste gia. Usa Scegli file per aprirlo.' }
                else { $dialog.Tag = $file.FileName; $dialog.DialogResult = 'OK' }
            }
        } finally { $file.Dispose() }
    })
    $dialog.Controls.Add($create)

    $cancel = [System.Windows.Forms.Button]::new()
    $cancel.Text = 'Annulla'
    $cancel.DialogResult = 'Cancel'
    $cancel.SetBounds(307, 100, 102, 34)
    $dialog.Controls.Add($cancel)
    $dialog.CancelButton = $cancel
    try { if ($dialog.ShowDialog() -eq 'OK') { return [string]$dialog.Tag } }
    finally { $dialog.Dispose() }
}

function Find-AppBrowser {
    foreach ($root in @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA)) {
        if (-not $root) { continue }
        $edge = Join-Path $root 'Microsoft\Edge\Application\msedge.exe'
        if (Test-Path -LiteralPath $edge) { return $edge }
    }
    foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)) {
        if (-not $root) { continue }
        $chrome = Join-Path $root 'Google\Chrome\Application\chrome.exe'
        if (Test-Path -LiteralPath $chrome) { return $chrome }
    }
}

function Open-App([string]$browser, [string]$url) {
    $arguments = '"--user-data-dir=' + $browserProfile + '" --app="' + $url +
        '" --no-first-run --no-default-browser-check --disable-background-networking --disable-sync --disable-extensions'
    Start-Process -FilePath $browser -ArgumentList $arguments
}

function Close-AppWindows {
    $filter = "Name = 'msedge.exe' OR Name = 'chrome.exe'"
    try {
        Get-CimInstance Win32_Process -Filter $filter | Where-Object {
            $_.CommandLine -and $_.CommandLine.Contains($browserProfile)
        } | ForEach-Object {
            $browserProcess = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue
            if ($browserProcess -and $browserProcess.MainWindowHandle -ne 0) { [void]$browserProcess.CloseMainWindow() }
        }
    } catch { }
}

function Get-StudioUrl([string]$work) {
    if (-not (Get-StudioProcess)) { return }
    $portFile = Join-Path $work 'studio-port.txt'
    if (-not (Test-Path -LiteralPath $portFile)) { return }
    $port = (Get-Content -LiteralPath $portFile -Raw).Trim()
    if ($port -notmatch '^\d{1,5}$') { return }
    $url = "http://127.0.0.1:$port"
    try {
        $ready = Invoke-RestMethod -Uri "$url/studio-health" -TimeoutSec 1
        if ($ready.app -eq 'studio-odontoiatrico' -and $ready.ready) { return $url }
    } catch { return }
}

$lock = [System.Threading.Mutex]::new($false, 'Local\StudioOdontoiatricoAvvio')
$acquired = $false
try {
    try { $acquired = $lock.WaitOne(12000) }
    catch [System.Threading.AbandonedMutexException] { $acquired = $true }
    if (-not $acquired) { throw 'Un altro avvio di Studio risulta in corso.' }

    if ($Stop) { Stop-Studio; exit 0 }

    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()
    [Net.WebRequest]::DefaultWebProxy = [Net.GlobalProxySelection]::GetEmptyWebProxy()
    $browser = Find-AppBrowser
    if (-not $browser) { throw 'Installa Microsoft Edge o Google Chrome per aprire la finestra Studio.' }
    [void](New-Item -ItemType Directory -Force -Path $defaultData)
    $recent = @(Read-Json $recentPath | Where-Object { $_ -is [string] -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -Unique -First 8)
    $database = if ($Choose) {
        Select-Database @($recent + $defaultDb | Select-Object -Unique)
    } elseif ($recent.Count) { $recent[0] }
    else { $defaultDb }
    if (-not $database) { exit 0 }
    $database = [IO.Path]::GetFullPath($database)

    $active = Read-Json $activePath
    if (Get-StudioProcess) {
        if ($active -and $active.database -eq $database) {
            $url = Get-StudioUrl $active.work
            if ($url) { Open-App $browser $url; exit 0 }
        }
        Close-AppWindows
        Stop-Studio
    }

    $work = $defaultData
    if ($database -ne $defaultDb) {
        $hasher = [Security.Cryptography.SHA256]::Create()
        try { $id = [BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($database.ToUpperInvariant()))).Replace('-', '') }
        finally { $hasher.Dispose() }
        $work = Join-Path $homePath ('Profili\' + $id)
        [void](New-Item -ItemType Directory -Force -Path $work)
    }
    Remove-Item -LiteralPath (Join-Path $work 'studio-port.txt'), (Join-Path $work 'studio-stop.txt') -ErrorAction SilentlyContinue
    @{ database = $database; work = $work } | ConvertTo-Json | Set-Content -LiteralPath $activePath -Encoding UTF8
    $env:STUDIO_DB_FILE = $database
    $env:STUDIO_DATA = $work
    $env:STUDIO_CONFIG = $config
    $env:STUDIO_DESKTOP = '1'
    $started = Start-Process -FilePath $runtime -ArgumentList 'app\index.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $work 'studio-output.log') `
        -RedirectStandardError (Join-Path $work 'studio-error.log')
    for ($attempt = 0; $attempt -lt 32; $attempt++) {
        $url = Get-StudioUrl $work
        if ($url) {
            $recent = @($database) + @($recent | Where-Object { $_ -ne $database })
            ConvertTo-Json -InputObject @($recent | Select-Object -First 8) | Set-Content -LiteralPath $recentPath -Encoding UTF8
            Open-App $browser $url
            exit 0
        }
        if ($started.HasExited) { break }
        Start-Sleep -Milliseconds 250
    }
    throw "Impossibile aprire il database. Consulta studio-error.log in $work."
} catch {
    if ($Stop) { exit 1 }
    Add-Type -AssemblyName System.Windows.Forms
    Show-Error $_.Exception.Message
} finally {
    if ($acquired) { $lock.ReleaseMutex() }
    $lock.Dispose()
}
exit 1
