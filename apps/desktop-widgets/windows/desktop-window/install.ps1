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

.PARAMETER BaseUrl
  Adresse HTTPS de Versatech OS (origine seule, sans chemin). Prefill les reglages si BaseUrl n'est pas
  encore enregistre. Defaut : https://os.versatech-dev.fr. Jamais de jeton ici.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install.ps1 -BaseUrl https://os.versatech-dev.fr
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$NoStart,
    [switch]$NoAutostart,
    [switch]$Uninstall,
    [switch]$PurgeData,
    [string]$BaseUrl = 'https://os.versatech-dev.fr'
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
    if ($PurgeData -and (Test-Path -LiteralPath $exe) -and $PSCmdlet.ShouldProcess('VersatechOS/ApiAccessToken', 'Supprimer le jeton du Credential Manager')) {
        # L'application supprime elle-meme son identifiant (--delete-token) : cmdkey ne sait pas cibler un identifiant generique par son nom.
        $deletion = Start-Process -FilePath $exe -ArgumentList '--delete-token' -Wait -PassThru
        if ($deletion.ExitCode -ne 0) {
            Write-Warning 'Le jeton n a pas pu etre supprime. Panneau de configuration > Gestionnaire d informations d identification > Informations d identification Windows > VersatechOS/ApiAccessToken.'
        }
    } elseif ($PurgeData -and -not (Test-Path -LiteralPath $exe)) {
        Write-Warning 'Executable introuvable : supprimez le jeton a la main (Gestionnaire d informations d identification > VersatechOS/ApiAccessToken).'
    }
    & $autostart -Mode Native -Remove -WhatIf:$WhatIfPreference
    if ((Test-Path -LiteralPath $appDir) -and $PSCmdlet.ShouldProcess($appDir, 'Supprimer les fichiers de l application')) {
        Remove-Item -LiteralPath $appDir -Recurse -Force
    }
    if ($PurgeData) {
        if ((Test-Path -LiteralPath $dataDir) -and $PSCmdlet.ShouldProcess($dataDir, 'Supprimer reglages, journal et donnees WebView2')) {
            Remove-Item -LiteralPath $dataDir -Recurse -Force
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
    if ($BaseUrl) { Write-Host "BaseUrl prevu : $($BaseUrl.Trim().TrimEnd('/')) (sans jeton)" }
    if (-not $NoAutostart) { Write-Host "Raccourci de demarrage prevu pour : $exe" }
    return
}

function Write-SuggestedBaseUrl {
    param([string]$Url)
    $trimmed = $Url.Trim().TrimEnd('/')
    if ($trimmed -notmatch '^https://[A-Za-z0-9.-]+(?::\d+)?$') {
        throw "BaseUrl invalide : utilisez https://domaine (sans chemin). Recu : $Url"
    }
    $settingsPath = Join-Path $dataDir 'settings.json'
    if (Test-Path -LiteralPath $settingsPath) {
        try {
            $existing = Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json
            if ($existing.BaseUrl) {
                Write-Host "Reglages : BaseUrl deja present, -BaseUrl ignore."
                return
            }
        } catch {
            Write-Warning "settings.json illisible : il sera recree avec BaseUrl seulement."
        }
    }
    if ($PSCmdlet.ShouldProcess($settingsPath, "Ecrire BaseUrl=$trimmed (sans jeton)")) {
        New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
        # JSON minimal, aucun secret : le jeton reste dans le Credential Manager via la fenetre Configurer.
        $payload = @{ BaseUrl = $trimmed; Format = 'medium'; Backdrop = 'acrylic' } | ConvertTo-Json -Compress
        Set-Content -LiteralPath $settingsPath -Value $payload -Encoding utf8
        Write-Host "Reglages : BaseUrl=$trimmed"
    }
}

Stop-Widget
New-Item -ItemType Directory -Force -Path $appDir | Out-Null
& dotnet publish $project -c Release -r win-x64 --self-contained false -o $appDir
if ($LASTEXITCODE -ne 0) { throw "La compilation a echoue (code $LASTEXITCODE). Copiez le message d'erreur ci-dessus." }
if (-not (Test-Path -LiteralPath $exe)) { throw "Executable introuvable apres la compilation : $exe" }

if ($BaseUrl) { Write-SuggestedBaseUrl -Url $BaseUrl }

if (-not $NoAutostart) { & $autostart -Mode Native -ExePath $exe }

if (-not $NoStart) {
    Start-Process -FilePath $exe -WorkingDirectory $appDir
    Write-Host 'Widget lance. Si le jeton n est pas encore saisi, une fenetre de configuration s ouvre (adresse prefill).'
}
Write-Host 'Installation terminee.'
