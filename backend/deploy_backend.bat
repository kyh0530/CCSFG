@echo off
:: 코드 페이지를 UTF-8(65001)로 변경
chcp 65001 > nul
echo ========================================
echo   WebCC 자동 배포 스크립트
echo ========================================
echo.

powershell -ExecutionPolicy Bypass -File "%~dp0deploy_backend.ps1"

set DONE_TIME=%time:~0,2%:%time:~3,2%:%time:~6,2%
set DONE_TIME=%DONE_TIME: =0%

if %ERRORLEVEL% EQU 0 (
    echo.
    echo 배포 성공! [완료: %DONE_TIME%]
) else (
    echo.
    echo 배포 실패! [완료: %DONE_TIME%]
)

pause >nul