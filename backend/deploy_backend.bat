@echo off
chcp 65001 > nul
:: [CCSFG] 차단 (2026-10-14): webCC 운영 서버(Z: = \\222.108.98.193\webcc)로 배포하는 스크립트.
:: CCSFG 에서 실행하면 webCC 운영 백엔드가 CCSFG 것으로 덮어써진다. CCSFG 신규 서버용으로 다시 만들 때까지 실행 금지.
echo [CCSFG] 이 배포 스크립트는 webCC 운영 서버 대상이라 차단되어 있습니다. (docs/ccsfg-spec.md 9장)
pause
exit /b 1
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