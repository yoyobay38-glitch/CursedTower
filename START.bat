@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "towerPython="
where py.exe >nul 2>nul
if not errorlevel 1 (
  py -3 -c "import sys" >nul 2>nul
  if not errorlevel 1 set "towerPython=py -3"
)
if not defined towerPython (
  where python.exe >nul 2>nul
  if not errorlevel 1 (
    python -c "import sys; sys.exit(sys.version_info.major != 3)" >nul 2>nul
    if not errorlevel 1 set "towerPython=python"
  )
)
if not defined towerPython (
  echo Нужен Python 3. Установите его и запустите START.bat ещё раз.
  pause
  exit /b 1
)

for /f %%P in ('powershell.exe -NoProfile -Command "$s=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0); $s.Start(); $s.LocalEndpoint.Port; $s.Stop()"') do set "towerPort=%%P"
if not defined towerPort (
  echo Не удалось выбрать порт для локального сервера.
  pause
  exit /b 1
)

set "towerUrl=http://127.0.0.1:%towerPort%/skeleton-viewer.html"
start "The Cursed Tower - local server" %towerPython% -m http.server %towerPort% --bind 127.0.0.1
powershell.exe -NoProfile -Command "$ProgressPreference='SilentlyContinue'; for($i=0;$i -lt 24;$i++){try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 $env:towerUrl; if($r.StatusCode -eq 200 -and $r.Content.Contains('skeleton-model.js?v=174')){Start-Process $env:towerUrl; exit 0} } catch {}; Start-Sleep -Milliseconds 300 }; exit 1"
if errorlevel 1 (
  echo Просмотрщик не открылся. Проверьте окно локального сервера.
  echo %towerUrl%
  pause
  exit /b 1
)
