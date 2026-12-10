@echo off
chcp 65001 >nul
setlocal EnableExtensions DisableDelayedExpansion
set "PYTHONUTF8=1"
pushd "%~dp0" || goto bad_folder

py -3 -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>nul
if not errorlevel 1 goto use_py
python -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>nul
if not errorlevel 1 goto use_python

echo Для запуска нужен Python 3.10 или новее.
echo Python для Windows можно загрузить с https://www.python.org/downloads/windows/
goto failed

:use_py
py -3 "tools\start-guardian-lab.py"
goto finished

:use_python
python "tools\start-guardian-lab.py"

:finished
if errorlevel 1 goto failed
popd
exit /b 0

:failed
echo.
pause
popd
exit /b 1

:bad_folder
echo Не удалось открыть папку стенда. Сначала распакуйте ZIP.
pause
exit /b 1
