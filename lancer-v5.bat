@echo off
set "PATH=C:\Program Files\nodejs;%LOCALAPPDATA%\Programs\nodejs;%PATH%"
cd /d "%~dp0"
echo Lancement de Forge Master Simulateur V5.0...
npm run dev -- --open
