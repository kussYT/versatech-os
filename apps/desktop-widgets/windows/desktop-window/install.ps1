<#
.SYNOPSIS
  Installe la fenetre native "Versatech OS - Widget bureau" pour l'utilisateur courant : compile, copie, demarrage auto, lance.

.DESCRIPTION
  NON TESTE sur Windows (ecrit depuis une VM Linux). Lire le script avant de l'executer. Il ne fait que :
    - compiler desktop-window\src avec le SDK .NET 8 (dotnet publish) vers %LOCALAPPDATA%\VersatechOS\Widget\app ;
    - creer le raccourci de demarrage automatique (via ..\autostart\install-autostart.ps1 -Mode Native) ;
    - lancer le widget.
  Ni droits administrateur, ni registre, ni jeton : l'adresse et le jeton se saisissent dans la fenetre du widget
  (clic droit sur la barre du haut -> Configurer), et le jeton va dans le Credential Manager de Windows.
  -WhatIf affiche ce qui serait fait sans rien ecrire (ne compile pas).

.PARAMETER NoStart
  Ne lance pas le widget a la fin.

.PARAMETER NoAutostart
  Ne cree pas le raccourci de demarrage automatique.

.PARAMETER Uninstall
  Arrete le widget, retire le raccourci de demarrage et supprime les fichiers de l'application. Les reglages et le jeton
  restent (voir README, section Desinstaller) sauf si -PurgeData est ajoute.

.PARAMETER PurgeData
  Avec -Uninstall : supprime aussi les reglages, le journal, les donnees WebView2 et le jeton du Credential Manager.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install.ps1
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$NoStart,
    [switch]$NoAutostart,
    [switch]$Uninstall,
    [switch]$PurgeData
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$project = Join-Path $here 'src\VersatechOs.DesktopWidget.csproj'
$autostart = Join-Path $here '..\autostart\install-autostart.ps1'
$dataDir = Join-Path $env:LOCALAPPDATA 'VersatechOS\Widget'
$appDir = Join-Path $dataDir 'app'
$exe = Join-Path $appDir 'VersatechOS.DesktopWidget.exe'
$processName = 'VersatechOS.DesktopWidget'

function Stop-Widget {
    $running = Get-Process -Name $processName -ErrorAction SilentlyContinue
    if ($running -and $PSCmdlet.ShouldProcess($processName, 'Arreter le widget')) {
        $running | Stop-Process -Force
        Start-Sleep -Milliseconds 500
    }
}

if ($Uninstall) {
    Stop-Widget
    & $autostart -Mode Native -Remove -WhatIf:$WhatIfPreference
    if ((Test-Path -LiteralPath $appDir) -and $PSCmdlet.ShouldProcess($appDir, 'Supprimer les fichiers de l application')) {
        Remove-Item -LiteralPath $appDir -Recurse -Force
    }
    if ($PurgeData) {
        if ((Test-Path -LiteralPath $dataDir) -and $PSCmdlet.ShouldProcess($dataDir, 'Supprimer reglages, journal et donnees WebView2')) {
            Remove-Item -LiteralPath $dataDir -Recurse -Force
        }
        if ($PSCmdlet.ShouldProcess('VersatechOS/ApiAccessToken', 'Supprimer le jeton du Credential Manager')) {
            # cmdkey /delete ne prend que le NOM de la cible, jamais la valeur du jeton.
            cmdkey /delete:VersatechOS/ApiAccessToken | Out-Null
        }
    }
    Write-Host 'Desinstallation terminee.'
    return
}

$dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
if (-not $dotnet) {
    throw 'Le SDK .NET 8 est introuvable. Installez-le : winget install Microsoft.DotNet.SDK.8 (puis rouvrez PowerShell).'
}
$sdks = & dotnet --list-sdks
if (-not ($sdks | Where-Object { $_ -match '^(8|9|10)\.' })) {
    throw 'Le SDK .NET 8 (ou plus recent) est requis. Installez-le : winget install Microsoft.DotNet.SDK.8'
}
if (-not (Test-Path -LiteralPath $project)) { throw "Projet introuvable : $project" }

Write-Host "Projet      : $project"
Write-Host "Destination : $appDir"

if (-not $PSCmdlet.ShouldProcess($appDir, 'Compiler et installer le widget')) {
    if (-not $NoAutostart) { Write-Host "Raccourci de demarrage prevu pour : $exe" }
    return
}

Stop-Widget
New-Item -ItemType Directory -Force -Path $appDir | Out-Null
& dotnet publish $project -c Release -r win-x64 --self-contained false -o $appDir
if ($LASTEXITCODE -ne 0) { throw "La compilation a echoue (code $LASTEXITCODE). Copiez le message d'erreur ci-dessus." }
if (-not (Test-Path -LiteralPath $exe)) { throw "Executable introuvable apres la compilation : $exe" }

if (-not $NoAutostart) { & $autostart -Mode Native -ExePath $exe }

if (-not $NoStart) {
    Start-Process -FilePath $exe -WorkingDirectory $appDir
    Write-Host 'Widget lance. Si l adresse et le jeton ne sont pas encore saisis, une fenetre de configuration s ouvre.'
}
Write-Host 'Installation terminee.'
