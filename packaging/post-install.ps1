param(
  [Parameter(Mandatory=$true)][string]$AppDir,
  [switch]$TestMode
)
$ErrorActionPreference = 'Stop'
if ($TestMode) { exit 0 }

$exe = Join-Path $AppDir 'FunctionAtlas.exe'
$uninstallScript = Join-Path $AppDir 'uninstall.ps1'
$shell = New-Object -ComObject WScript.Shell

foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  if (-not $dir) { continue }
  $lnkPath = Join-Path $dir 'Function Atlas.lnk'
  $lnk = $shell.CreateShortcut($lnkPath)
  $lnk.TargetPath = $exe
  $lnk.WorkingDirectory = $AppDir
  $lnk.IconLocation = "$exe,0"
  $lnk.Description = 'Function Atlas - math function recognition and graphing'
  $lnk.Save()
}

$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FunctionAtlas'
New-Item -Path $reg -Force | Out-Null
Set-ItemProperty -Path $reg -Name 'DisplayName' -Value 'Function Atlas'
Set-ItemProperty -Path $reg -Name 'DisplayVersion' -Value '1.0.0'
Set-ItemProperty -Path $reg -Name 'Publisher' -Value 'Agoying'
Set-ItemProperty -Path $reg -Name 'InstallLocation' -Value $AppDir
Set-ItemProperty -Path $reg -Name 'DisplayIcon' -Value "$exe,0"
Set-ItemProperty -Path $reg -Name 'UninstallString' -Value ('powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $uninstallScript + '"')
Set-ItemProperty -Path $reg -Name 'NoModify' -Value 1 -Type DWord
Set-ItemProperty -Path $reg -Name 'NoRepair' -Value 1 -Type DWord
exit 0
