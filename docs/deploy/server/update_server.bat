@echo off
rem [CCSFG 2026-12-14] 서버 적용 - 이 파일을 더블클릭하면 관리자 권한으로 update_server.ps1 을 실행한다
rem   쓰는 법: 배포 zip 을 E:\kyh 에 풀고 → E:\kyh\ccsfg_<날짜_시각>\server\update_server.bat 더블클릭 → [예]
net session >nul 2>&1
if errorlevel 1 (
  echo 관리자 권한으로 다시 엽니다. 묻는 창이 나오면 [예]를 누르세요.
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo.
echo ===== CCSFG 서버 적용 (%~dp0) =====
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update_server.ps1"
if errorlevel 1 (
  echo.
  echo [실패] 위 빨간 글자를 캡처해 보내 주세요.
) else (
  echo.
  echo [완료] 브라우저에서 Ctrl+F5 로 확인하세요.
)
echo.
pause
