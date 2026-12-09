@echo off
title SKYLINE OPS — Offline Dual-Screen Booth Launcher
echo ============================================================
echo   SKYLINE OPS (3D Booth FPS) — Zero-Wi-Fi Local Launcher
echo ============================================================
echo Starting local booth server on http://127.0.0.1:4173 ...
start "" /b npx vite preview --host 127.0.0.1 --port 4173
timeout /t 2 /nobreak >nul
echo Launching Screen 1 (Player Station) and Screen 2 (Stage TV)...
start "" "http://127.0.0.1:4173/"
start "" "http://127.0.0.1:4173/#stage"
echo Booth Ready! Drag the Stage TV window onto Monitor 2.
pause
