@echo off
REM ------------------------------------------------------------------
REM  Data Communications Project - live demo launcher (Windows)
REM  Opens the three programs in the correct order:
REM    1) Server   2) Client 2 (monitor)   3) Client 1 (sensor)
REM  Start Wireshark capture on "Adapter for loopback traffic capture"
REM  BEFORE running this file. Filter: tcp.port == 5005 || tcp.port == 5006
REM ------------------------------------------------------------------
cd /d "%~dp0src"

where python >nul 2>nul
if %errorlevel%==0 (set PY=python) else (set PY=py)

start "SERVER - IoT Gateway" cmd /k %PY% server_gateway.py
timeout /t 2 /nobreak >nul
start "CLIENT 2 - Monitoring Center" cmd /k %PY% client2_monitor.py
timeout /t 2 /nobreak >nul
start "CLIENT 1 - Sensor Node" cmd /k %PY% client1_sensor.py
