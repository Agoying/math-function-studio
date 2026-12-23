$ErrorActionPreference = 'SilentlyContinue'
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
foreach ($dir in @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))) {
  if ($dir) { Remove-Item -LiteralPath (Join-Path $dir 'Function Atlas.lnk') -Force -ErrorAction SilentlyContinue }
}
Remove-Item -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FunctionAtlas' -Recurse -Force -ErrorAction SilentlyContinue
# Web 资源缓存一并清理（下次运行会重新释放）
$cache = Join-Path $env:LOCALAPPDATA 'FunctionAtlas'
if ($AppDir -notlike "$cache*") { Remove-Item -LiteralPath $cache -Recurse -Force -ErrorAction SilentlyContinue }
# 由独立 cmd 进程等待本脚本退出后删除安装目录（Windows 不允许运行中的脚本删除自身所在目录）
try {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'cmd.exe'
  $psi.Arguments = '/d /c ping 127.0.0.1 -n 3 >nul & rmdir /s /q "' + $AppDir + '"'
  $psi.WindowStyle = 'Hidden'
  $psi.CreateNoWindow = $true
  $psi.UseShellExecute = $false
  [System.Diagnostics.Process]::Start($psi) | Out-Null
} catch { }
exit 0
