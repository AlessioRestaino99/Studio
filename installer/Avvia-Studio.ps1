param([switch]$Stop, [switch]$Install)

$ErrorActionPreference = 'Stop'
$runtime = Join-Path $PSScriptRoot 'StudioServer.exe'
$homePath = Join-Path $env:LOCALAPPDATA 'Studio'
$defaultData = Join-Path $homePath 'Dati'
$defaultDb = Join-Path $defaultData 'studio.sqlite'
$config = Join-Path $homePath 'studio.env'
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
    $dialog = [Windows.Forms.Form]::new()
    $dialog.Text = 'Studio'
    $dialog.Icon = [Drawing.Icon]::new((Join-Path $PSScriptRoot 'Studio.ico'))
    $dialog.StartPosition = 'CenterScreen'
    $dialog.ClientSize = [Drawing.Size]::new(480,165)
    $dialog.FormBorderStyle = 'FixedDialog'
    $dialog.MaximizeBox = $false
    $label = [Windows.Forms.Label]::new()
    $label.SetBounds(18,18,444,94)
    $label.Text = $message
    $ok = [Windows.Forms.Button]::new()
    $ok.SetBounds(355,118,104,32)
    $ok.Text = 'OK'
    $ok.DialogResult = 'OK'
    $dialog.Controls.AddRange(@($label,$ok))
    $dialog.AcceptButton = $ok
    try { [void]$dialog.ShowDialog() } finally { $dialog.Dispose() }
}

function New-StudioDatabase([string]$path) {
    $window = [Windows.Markup.XamlReader]::Parse(@"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Title="Studio | Nuovo database" Width="510" SizeToContent="Height" WindowStartupLocation="CenterScreen" ResizeMode="NoResize" Background="#F4F8FA" Foreground="#153752" FontFamily="Segoe UI" FontSize="15">
 <StackPanel Margin="32">
  <TextBlock Text="STUDIO    /    NUOVO DATABASE" FontSize="12" FontWeight="Bold" Foreground="#007568"/>
  <TextBlock Text="Protezione dei dati" FontSize="27" FontWeight="SemiBold" Margin="0,8"/>
  <TextBlock Name="FileName" TextWrapping="Wrap" Foreground="#526979" Margin="0,0,0,20"/>
  <CheckBox Name="Protect" IsChecked="True" Content="Cifra il database con una password" FontWeight="SemiBold"/>
  <StackPanel Name="Fields">
   <TextBlock Text="Password (almeno 12 caratteri)" Margin="0,18,0,6"/>
   <PasswordBox Name="Secret" MaxLength="256" Padding="8"/>
   <TextBlock Text="Conferma password" Margin="0,12,0,6"/>
   <PasswordBox Name="Repeat" MaxLength="256" Padding="8"/>
  </StackPanel>
  <TextBlock Name="Notice" TextWrapping="Wrap" Margin="0,16" Foreground="#924410" Text="Conserva la password in un luogo sicuro. Se la perdi, non potrai riaprire il file."/>
  <Button Name="Create" Content="Crea database" IsDefault="True" Background="#006F65" Foreground="White" BorderThickness="0" Padding="14" Cursor="Hand"/>
 </StackPanel>
</Window>
"@)
    $window.Icon = [Windows.Media.Imaging.BitmapFrame]::Create([Uri](Join-Path $PSScriptRoot 'Studio.ico'))
    $window.FindName('FileName').Text = $path
    $protect = $window.FindName('Protect')
    $protect.Add_Click({
        $window.FindName('Fields').Visibility = if ($protect.IsChecked) { 'Visible' } else { 'Collapsed' }
        $window.FindName('Notice').Text = if ($protect.IsChecked) { 'Senza la password non potrai riaprire il file.' }
        else { 'Il database sarà in chiaro e Studio si aprirà senza password. Chi ha accesso al file potrà leggere i dati dei pazienti.' }
    })
    $window.FindName('Create').Add_Click({
        $secret = ''
        if ($protect.IsChecked) {
            $secret = $window.FindName('Secret').Password
            if ($secret.Trim().Length -lt 12) { Show-Error 'Usa almeno 12 caratteri.'; return }
            if (-not [string]::Equals($secret, $window.FindName('Repeat').Password, [StringComparison]::Ordinal)) { Show-Error 'Le password non coincidono.'; return }
        }
        try {
            $info = [Diagnostics.ProcessStartInfo]::new()
            $info.FileName = $runtime
            $info.WorkingDirectory = $PSScriptRoot
            $info.Arguments = 'app\index.mjs --create-database "' + $path + '"'
            $info.UseShellExecute = $false
            $info.CreateNoWindow = $true
            $info.RedirectStandardInput = $true
            $child = [Diagnostics.Process]::Start($info)
            try {
                $json = ConvertTo-Json -Compress -InputObject @{ password = $secret }
                $bytes = [Text.Encoding]::UTF8.GetBytes($json)
                $child.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
                $child.StandardInput.BaseStream.Close()
                $child.WaitForExit()
                if ($child.ExitCode -ne 0) { throw 'Creazione non riuscita. Verifica il percorso e i permessi di scrittura.' }
            } finally { $child.Dispose() }
            $window.DialogResult = $true
        } catch { Show-Error $_.Exception.Message }
    })
    return $window.ShowDialog()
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
    $portFile = Join-Path $work 'studio-port.txt'
    if (-not (Test-Path -LiteralPath $portFile)) { return }
    $port = ([string](Get-Content -LiteralPath $portFile -Raw -ErrorAction SilentlyContinue)).Trim()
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
    Add-Type -AssemblyName PresentationFramework
    if ($Install) {
        if ((Test-Path -LiteralPath $defaultDb) -or (New-StudioDatabase $defaultDb)) { exit 0 }
        exit 1
    }
    $browser = Find-AppBrowser
    if (-not $browser) { throw 'Installa Microsoft Edge o Google Chrome per aprire la finestra Studio.' }
    [void](New-Item -ItemType Directory -Force -Path $defaultData)
    $database = $defaultDb
    if (-not (Test-Path -LiteralPath $database -PathType Leaf)) {
        throw "Database di Studio non trovato in $database. Verifica il file prima di riaprire Studio."
    }

    $active = Read-Json $activePath
    if (Get-StudioProcess) {
        if ($active -and $active.database -eq $database -and $active.work -eq $defaultData) {
            $url = Get-StudioUrl $defaultData
            if ($url) { Open-App $browser $url; exit 0 }
        }
        Close-AppWindows
        Stop-Studio
    }

    $work = $defaultData
    Remove-Item -LiteralPath (Join-Path $work 'studio-port.txt'), (Join-Path $work 'studio-stop.txt') -ErrorAction SilentlyContinue
    @{ database = $database; work = $work } | ConvertTo-Json | Set-Content -LiteralPath $activePath -Encoding UTF8
    $env:STUDIO_DATA = $work
    $env:STUDIO_CONFIG = $config
    $env:STUDIO_DESKTOP = '1'
    $started = Start-Process -FilePath $runtime -ArgumentList 'app\index.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $work 'studio-output.log') `
        -RedirectStandardError (Join-Path $work 'studio-error.log')
    for ($attempt = 0; $attempt -lt 80; $attempt++) {
        $url = Get-StudioUrl $work
        if ($url) {
            Open-App $browser $url
            exit 0
        }
        if ($started.HasExited) { break }
        Start-Sleep -Milliseconds 250
    }
    throw "Il server di Studio non risponde. Consulta studio-error.log in $work."
} catch {
    if ($Stop) { exit 1 }
    Add-Type -AssemblyName System.Windows.Forms
    Show-Error $_.Exception.Message
} finally {
    if ($acquired) { $lock.ReleaseMutex() }
    $lock.Dispose()
}
exit 1
