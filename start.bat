@echo off
title HostelEase
cd /d "%~dp0"
echo Starting HostelEase...
echo.
echo Starting Backend (port 5001)...
start "HostelEase-Backend" cmd /k "npm run server:dev"
echo Starting Frontend (Expo port 8081)...
start "HostelEase-Frontend" cmd /k "npm run dev"
echo.
echo Both servers are starting in separate windows.
echo Backend  -> http://localhost:5001
echo Frontend -> http://localhost:8081
echo.
