@echo off
title VenomGuard (विषकवच) - Antivenom Emergency Network
echo ========================================================
echo   VenomGuard - Rapid Antivenom Finder & Emergency Radar
echo ========================================================
echo.
echo Starting VenomGuard server on http://127.0.0.1:8000 ...
echo.
start http://127.0.0.1:8000
node server.js
pause
