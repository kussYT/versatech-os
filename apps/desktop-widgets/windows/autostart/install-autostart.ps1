<#
.SYNOPSIS
  Lance le widget "Aujourd'hui" de Versatech OS a l'ouverture de session Windows (raccourci dossier Demarrage).
  Deux modes : Pwa (fenetre Edge, repli) et Native (fenetre native du lot W-5, desktop-window/).

.DESCRIPTION
  NON TESTE sur Windows (ecrit depuis une VM Linux). Lire le script avant de l'executer ; il ne fait que :
    - creer (ou, avec -Remove, supprimer) UN raccourci dans le dossier Demarrage de l'utilisateur courant ;
    - ne touche ni au registre, ni aux taches planifiees, ni aux droits administrateur ;
    - ne lit, ne demande et n'ecrit aucun jeton ni mot de passe (la PWA utilise la session du navigateur ; la fenetre
      native lit son jeton dans le Credential Manager, configure depuis la fenetre elle-meme).
  -WhatIf affiche ce qui serait fait sans rien ecrire.

.PARAMETER Mode
  Pwa (defaut) : raccourci vers Edge (BaseUrl obligatoire). Native : raccourci vers la fenetre native (ExePath obligatoire).
  Chaque mode a son propre raccourci ; -Remove ne retire que celui du mode choisi.

.PARAMETER ExePath
  Mode Native : chemin de VersatechOS.DesktopWidget.exe (produit par desktop-window/install.ps1).

.PARAMETER BaseUrl
  Adresse de l'instance Versatech OS, HTTPS (ou http://localhost pour le developpement). Ex : https://os.exemple.fr

.PARAMETER Format
  compact | medium | large (format initial du widget).

.PARAMETER AppId
  Identifiant Edge de la PWA installee (edge://apps -> Details -> ID). Recommande : le widget s'ouvre alors comme
  l'application installee. Sans AppId, le script ouvre l'adresse en mode application (--app), fenetre dimensionnee.

.PARAMETER ProfileDirectory
  Profil Edge qui porte la session Versatech OS (Default par defaut).

.PARAMETER Width / Height / X / Y
  Taille et position de la fenetre (mode --app uniquement). X / Y negatifs : position choisie par Edge.

.EXAMPLE
  .\install-autostart.ps1 -BaseUrl https://os.exemple.fr -Format medium -AppId abcdefghijklmnopabcdefghijklmnop

.EXAMPLE
  .\install-autostart.ps1 -Remove
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [ValidateSet('Pwa', 'Native')]
    [string]$Mode = 'Pwa',
    [string]$ExePath,
    [string]$BaseUrl,
    [ValidateSet('compact', 'medium', 'large')]
    [string]$Format = 'medium',
    [ValidatePattern('^[a-p]{32}$')]
    [string]$AppId,
    [string]$ProfileDirectory = 'Default',
    [int]$Width = 380,
    [int]$Height = 640,
    [int]$X = -1,
    [int]$Y = -1,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$StartupDir = [Environment]::GetFolderPath('Startup')
$PwaShortcutPath = Join-Path $StartupDir 'Versatech OS - Aujourd-hui.lnk'
$NativeShortcutPath = Join-Path $StartupDir 'Versatech OS - Widget bureau.lnk'
$ShortcutPath = if ($Mode -eq 'Native') { $NativeShortcutPath } else { $PwaShortcutPath }

if ($Remove) {
    if (Test-Path -LiteralPath $ShortcutPath) {
        if ($PSCmdlet.ShouldProcess($ShortcutPath, 'Supprimer le raccourci de demarrage')) {
            Remove-Item -LiteralPath $ShortcutPath
            Write-Host "Raccourci supprime : $ShortcutPath"
        }
    } else {
        Write-Host "Aucun raccourci a supprimer : $ShortcutPath"
    }
    return
}

if ($Mode -eq 'Native') {
    if (-not $ExePath) { throw 'ExePath est obligatoire en mode Native (VersatechOS.DesktopWidget.exe).' }
    if (-not (Test-Path -LiteralPath $ExePath -PathType Leaf)) { throw "Executable introuvable : $ExePath" }
    $ExePath = (Resolve-Path -LiteralPath $ExePath).Path
    if ([IO.Path]::GetExtension($ExePath) -ne '.exe') { throw 'ExePath doit etre un fichier .exe.' }

    Write-Host "Executable : $ExePath"
    Write-Host "Raccourci  : $ShortcutPath"
    if (Test-Path -LiteralPath $PwaShortcutPath) {
        Write-Warning "Le raccourci PWA existe aussi ($PwaShortcutPath) : deux widgets s'ouvriront. Retirez-le avec -Mode Pwa -Remove."
    }
    if ($PSCmdlet.ShouldProcess($ShortcutPath, 'Creer le raccourci de demarrage')) {
        $shell = New-Object -ComObject WScript.Shell
        $link = $shell.CreateShortcut($ShortcutPath)
        $link.TargetPath = $ExePath
        $link.Arguments = ''
        $link.WorkingDirectory = Split-Path -Parent $ExePath
        $link.Description = 'Versatech OS - widget bureau'
        $link.Save()
        Write-Host 'Raccourci cree. Le widget se lancera a la prochaine ouverture de session.'
    }
    return
}

if (-not $BaseUrl) { throw 'BaseUrl est obligatoire (ex : https://os.exemple.fr).' }
try { $uri = [Uri]$BaseUrl } catch { throw "BaseUrl invalide : $BaseUrl" }
$isHttps = $uri.Scheme -eq 'https'
$isLocalHttp = $uri.Scheme -eq 'http' -and @('localhost', '127.0.0.1') -contains $uri.Host
if (-not ($isHttps -or $isLocalHttp)) { throw 'BaseUrl doit etre en HTTPS (http seulement pour localhost).' }
if ($uri.UserInfo -or $uri.Query -or $uri.Fragment -or ($uri.AbsolutePath -ne '/')) {
    throw 'BaseUrl doit etre une origine seule (pas d identifiants, de chemin, de requete ni de fragment).'
}

$edge = $null
foreach ($candidate in @(
        (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe' -ErrorAction SilentlyContinue).'(default)',
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
        (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'))) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { $edge = $candidate; break }
}
if (-not $edge) { throw 'Microsoft Edge (msedge.exe) introuvable.' }

$widgetUrl = '{0}/widget?format={1}' -f $uri.GetLeftPart([UriPartial]::Authority), $Format
if ($AppId) {
    $arguments = '--profile-directory="{0}" --app-id={1}' -f $ProfileDirectory, $AppId
} else {
    $arguments = '--profile-directory="{0}" --app="{1}" --window-size={2},{3}' -f $ProfileDirectory, $widgetUrl, $Width, $Height
    if ($X -ge 0 -and $Y -ge 0) { $arguments += (' --window-position={0},{1}' -f $X, $Y) }
}

Write-Host "Edge      : $edge"
Write-Host "Arguments : $arguments"
Write-Host "Raccourci : $ShortcutPath"

if ($PSCmdlet.ShouldProcess($ShortcutPath, 'Creer le raccourci de demarrage')) {
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($ShortcutPath)
    $link.TargetPath = $edge
    $link.Arguments = $arguments
    $link.WorkingDirectory = Split-Path -Parent $edge
    $link.Description = 'Versatech OS - widget Aujourd-hui'
    $link.Save()
    Write-Host 'Raccourci cree. Il se lancera a la prochaine ouverture de session.'
}
