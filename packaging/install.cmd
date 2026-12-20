@echo off
setlocal
set "SRC=%~dp0"
set "TESTMODE="
if defined FA_INSTALL_ROOT (
  set "APPDIR=%FA_INSTALL_ROOT%"
  set "TESTMODE=-TestMode"
) else (
  set "APPDIR=%LOCALAPPDATA%\Programs\FunctionAtlas"
)
if not exist "%APPDIR%" mkdir "%APPDIR%" || exit /b 1
copy /Y "%SRC%FunctionAtlas.exe" "%APPDIR%\FunctionAtlas.exe" >nul || exit /b 1
copy /Y "%SRC%uninstall.ps1" "%APPDIR%\uninstall.ps1" >nul || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SRC%post-install.ps1" -AppDir "%APPDIR%" %TESTMODE%
if errorlevel 1 exit /b 1
if defined FA_INSTALL_ROOT goto done
if /I "%~1"=="/quiet" goto done
start "" "%APPDIR%\FunctionAtlas.exe"
:done
exit /b 0
