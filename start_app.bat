@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   PCOS Wellness Tracker - Local Launcher
echo ==================================================

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python was not found in PATH.
    pause
    exit /b 1
)

if not exist "Backend\.env" (
    echo [ERROR] Backend\.env is missing. Copy Backend\.env.example to Backend\.env first.
    pause
    exit /b 1
)

echo [1/4] Checking MongoDB service...
sc query MongoDB | findstr /i "RUNNING" >nul 2>&1
if errorlevel 1 (
    echo MongoDB service is not running. Attempting to start MongoDB...
    net start MongoDB >nul 2>&1
)

echo [2/4] Verifying database connectivity and indexes...
pushd Backend
python -c "from database import check_database_connection, ensure_all_indexes, seed_default_professionals_if_empty; check_database_connection(); ensure_all_indexes(); seed_default_professionals_if_empty(); print('[OK] MongoDB connected and ready.')"
if errorlevel 1 (
    popd
    echo [ERROR] Could not connect to MongoDB at 127.0.0.1:27017.
    echo Ensure the MongoDB service is running and try again.
    pause
    exit /b 1
)
popd

echo [3/4] Starting Backend API on http://127.0.0.1:8000 ...
netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
    start "PCOS Backend API (8000)" cmd /k python -m uvicorn main:app --app-dir Backend --host 127.0.0.1 --port 8000
) else (
    echo [INFO] Port 8000 is already listening. Skipping Backend launch.
)

echo [4/4] Starting Frontend server on http://127.0.0.1:5500 ...
netstat -ano | findstr ":5500 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
    start "PCOS Frontend (5500)" cmd /k python -m http.server 5500 --bind 127.0.0.1 --directory frontend
) else (
    echo [INFO] Port 5500 is already listening. Skipping Frontend launch.
)

timeout /t 2 /nobreak >nul
python -c "import urllib.request; print('[OK] Backend /health:', urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5).read().decode())"
if errorlevel 1 (
    echo [WARN] Backend did not respond yet on http://127.0.0.1:8000/health. Check the Backend window for details.
) else (
    echo.
    echo Opening http://127.0.0.1:5500/index.html ...
    start "" "http://127.0.0.1:5500/index.html"
)

echo.
echo Backend API : http://127.0.0.1:8000
echo API Docs    : http://127.0.0.1:8000/docs
echo Frontend    : http://127.0.0.1:5500/index.html
echo.
pause
