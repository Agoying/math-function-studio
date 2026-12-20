$ErrorActionPreference = 'SilentlyContinue'
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  if ($dir) { Remove-Item -LiteralPath (Join-Path $dir 'Function Atlas.lnk') -Force -ErrorAction SilentlyContinue }
}
Remove-Item -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FunctionAtlas' -Recurse -Force -ErrorAction SilentlyContinue
# Web 资源缓存一并清理（下次运行会重新释放）
$cache = Join-Path $env:LOCALAPPDATA 'FunctionAtlas'
if ($AppDir -notlike "$cache*") { Remove-Item -LiteralPath $cache -Recurse -Force -ErrorAction SilentlyContinue }
$escaped = $AppDir.Replace("'", "''")
$cleanup = "Start-Sleep -Milliseconds 900; Remove-Item -LiteralPath '$escaped' -Recurse -Force -ErrorAction SilentlyContinue"
Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile','-WindowStyle','Hidden','-Command',$cleanup)
exit 0
