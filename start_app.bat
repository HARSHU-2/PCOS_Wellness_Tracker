@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
set "BACKEND_DIR=%ROOT_DIR%\Backend"
set "FRONTEND_DIR=%ROOT_DIR%\frontend"
set "VENV_PYTHON=%BACKEND_DIR%\venv\Scripts\python.exe"
set "PYTHON_EXE="

echo ==================================================
echo   PCOS Wellness Tracker - Local Launcher
echo ==================================================

REM 1. Select Python interpreter (always prefer Backend\venv)
if exist "%VENV_PYTHON%" (
    set "PYTHON_EXE=%VENV_PYTHON%"
    echo [OK] Using virtual environment: Backend\venv\Scripts\python.exe
) else (
    echo [WARN] Backend\venv\Scripts\python.exe was not found.
    where python >nul 2>&1
    if errorlevel 1 (
        echo [ERROR] Neither Backend\venv nor system Python was found.
        echo Create the virtual environment inside Backend\venv and install Backend\requirements.txt.
        pause
        exit /b 1
    )
    for /f "delims=" %%P in ('where python') do if not defined PYTHON_EXE set "PYTHON_EXE=%%P"
    echo [WARN] Falling back to system Python: %PYTHON_EXE%
)

REM 2. Check required folders and Backend\.env
if not exist "%BACKEND_DIR%\main.py" (
    echo [ERROR] Backend\main.py not found. Run start_app.bat from the project root folder.
    pause
    exit /b 1
)

if not exist "%FRONTEND_DIR%\index.html" (
    echo [ERROR] frontend\index.html not found. Run start_app.bat from the project root folder.
    pause
    exit /b 1
)

if not exist "%FRONTEND_DIR%\login.html" (
    echo [ERROR] frontend\login.html not found. Run start_app.bat from the project root folder.
    pause
    exit /b 1
)

if not exist "%BACKEND_DIR%\.env" (
    echo [ERROR] Backend\.env is missing. Copy Backend\.env.example to Backend\.env and configure MONGO_URI and SECRET_KEY.
    pause
    exit /b 1
)

REM 3. Check required Python packages in the selected interpreter
"%PYTHON_EXE%" -c "import fastapi, uvicorn, pymongo, dotenv, passlib, bcrypt, jose, pydantic, email_validator" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Required Python packages are missing in: %PYTHON_EXE%
    echo Run: "%PYTHON_EXE%" -m pip install -r "%BACKEND_DIR%\requirements.txt"
    pause
    exit /b 1
)

REM 4. Check MongoDB Windows service status
echo.
echo [1/4] Checking MongoDB service...
sc query MongoDB >nul 2>&1
if errorlevel 1 goto :mongo_service_unavailable
sc query MongoDB | findstr /i "RUNNING" >nul 2>&1
if errorlevel 1 goto :mongo_service_stopped
echo [OK] MongoDB service is already running.
goto :verify_db

:mongo_service_unavailable
echo [WARN] Windows service "MongoDB" was not found or could not be queried.
echo        Continuing to test direct connectivity to MongoDB...
goto :verify_db

:mongo_service_stopped
echo MongoDB service is stopped. Attempting to start MongoDB...
net start MongoDB
if errorlevel 1 (
    echo [WARN] Could not start the MongoDB service automatically.
    echo        If you see "Access is denied", run this launcher as Administrator,
    echo        or start MongoDB manually via services.msc.
) else (
    echo [OK] MongoDB service started.
)

:verify_db
REM 5. Verify database connectivity and indexes
echo.
echo [2/4] Verifying database connectivity and indexes...
pushd "%BACKEND_DIR%"
"%PYTHON_EXE%" -c "from database import check_database_connection, ensure_all_indexes, seed_default_professionals_if_empty; check_database_connection(); ensure_all_indexes(); seed_default_professionals_if_empty(); print('[OK] MongoDB connected, indexes verified, and ready.')"
if errorlevel 1 (
    popd
    echo [ERROR] Could not connect to MongoDB.
    echo         Check that MongoDB is running and MONGO_URI in Backend\.env is valid.
    pause
    exit /b 1
)
popd

REM 6. Check / start Backend API on port 8000
echo.
echo [3/4] Checking Backend API on http://127.0.0.1:8000 ...
netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 goto :check_existing_backend

echo Starting FastAPI Backend in Backend\ ...
start "PCOS Backend API (8000)" /D "%BACKEND_DIR%" cmd /k ""%PYTHON_EXE%" -m uvicorn main:app --host 127.0.0.1 --port 8000"
goto :check_frontend

:check_existing_backend
"%PYTHON_EXE%" -c "import urllib.request, json, sys; data = json.loads(urllib.request.urlopen('http://127.0.0.1:8000/', timeout=3).read().decode()); sys.exit(0 if 'PCOS Wellness Tracker Backend' in str(data.get('message', '')) else 2)" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Port 8000 is already in use by another application, not PCOS Wellness Tracker Backend.
    echo         Stop that application or free port 8000, then run start_app.bat again.
    pause
    exit /b 1
)
echo [OK] PCOS Wellness Tracker Backend is already running on port 8000. Reusing existing server.

:check_frontend
REM 7. Check / start Frontend HTTP server on port 5500 (root = frontend\)
echo.
echo [4/4] Checking Frontend server on http://127.0.0.1:5500 ...
netstat -ano | findstr ":5500 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 goto :check_existing_frontend

echo Starting Python HTTP server with root = frontend\ ...
start "PCOS Frontend (5500)" /D "%FRONTEND_DIR%" cmd /k ""%PYTHON_EXE%" -m http.server 5500 --bind 127.0.0.1 --directory "%FRONTEND_DIR%""
goto :wait_ready

:check_existing_frontend
"%PYTHON_EXE%" -c "import urllib.request, sys; body = urllib.request.urlopen('http://127.0.0.1:5500/login.html', timeout=3).read().decode('utf-8', 'ignore'); sys.exit(0 if 'PCOS Wellness Tracker' in body else 2)" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Port 5500 is already in use by another server or VS Code Live Server at the wrong root folder.
    echo         Close that server so frontend\ can be served at http://127.0.0.1:5500/, then run start_app.bat again.
    pause
    exit /b 1
)
echo [OK] PCOS Wellness Tracker Frontend is already running on port 5500. Reusing existing server.

:wait_ready
REM 8. Wait until FastAPI /health and Frontend login.html are ready
echo.
echo Waiting for Backend and Frontend to become ready...
set "BACKEND_READY=0"
set "FRONTEND_READY=0"
for /L %%I in (1,1,25) do (
    if "!BACKEND_READY!"=="0" (
        "%PYTHON_EXE%" -c "import urllib.request, sys; r = urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2); sys.exit(0 if r.status == 200 and b'connected' in r.read() else 1)" >nul 2>&1
        if not errorlevel 1 set "BACKEND_READY=1"
    )
    if "!FRONTEND_READY!"=="0" (
        "%PYTHON_EXE%" -c "import urllib.request, sys; r = urllib.request.urlopen('http://127.0.0.1:5500/login.html', timeout=2); sys.exit(0 if r.status == 200 and b'PCOS Wellness Tracker' in r.read() else 1)" >nul 2>&1
        if not errorlevel 1 set "FRONTEND_READY=1"
    )
    if "!BACKEND_READY!"=="1" if "!FRONTEND_READY!"=="1" goto :servers_ready
    timeout /t 1 /nobreak >nul
)

:servers_ready
if "!BACKEND_READY!"=="0" (
    echo [ERROR] Backend did not become ready at http://127.0.0.1:8000/health within 25 seconds.
    echo         Check the Backend terminal window for error details.
    pause
    exit /b 1
)
echo [OK] Backend /health responded HTTP 200 - database connected.

if "!FRONTEND_READY!"=="0" (
    echo [ERROR] Frontend did not become ready at http://127.0.0.1:5500/login.html within 25 seconds.
    echo         Check the Frontend terminal window for error details.
    pause
    exit /b 1
)
echo [OK] Frontend /login.html responded HTTP 200.

echo.
echo Opening http://127.0.0.1:5500/index.html ...
start "" "http://127.0.0.1:5500/index.html"

echo.
echo ==================================================
echo   Frontend : http://127.0.0.1:5500/index.html
echo   Login    : http://127.0.0.1:5500/login.html
echo   Backend  : http://127.0.0.1:8000
echo   API Docs : http://127.0.0.1:8000/docs
echo ==================================================
echo Existing server windows were left running.
echo.
pause
