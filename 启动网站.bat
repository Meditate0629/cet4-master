@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  CET-4 MASTER 正在启动...
echo  浏览器地址：http://127.0.0.1:4173/CET4-MASTER/
echo  关闭这个窗口即可停止网站。
echo.
start "" "http://127.0.0.1:4173/CET4-MASTER/"
where node >nul 2>nul
if %errorlevel%==0 (
  node "%~dp0server.js"
) else (
  cd /d "%~dp0.."
  uv run python -m http.server 4173 --bind 127.0.0.1
)
pause
