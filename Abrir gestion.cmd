@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo No se encuentra Node.js en este equipo.
  pause
  exit /b 1
)
if not exist ".env.local" (
  echo Falta la configuracion privada .env.local del proyecto.
  pause
  exit /b 1
)

powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $listener=Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if (-not $listener) { Start-Process -FilePath 'node' -ArgumentList '--env-file=.env.local','server.mjs' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden }; for ($i=0; $i -lt 10; $i++) { try { $page=Invoke-WebRequest -Uri 'http://127.0.0.1:3000/' -UseBasicParsing -TimeoutSec 2; if ($page.Content -match 'Enrique y Shinyi') { exit 0 } } catch {}; Start-Sleep -Seconds 1 }; exit 1"
if errorlevel 1 (
  echo No se ha podido iniciar la web de la boda en el puerto 3000.
  echo Comprueba si otro programa esta utilizando ese puerto.
  pause
  exit /b 1
)

start "" "http://127.0.0.1:3000/gestion.html"
endlocal
