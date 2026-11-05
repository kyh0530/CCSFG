@echo off
chcp 65001 > nul
:: [CCSFG] 차단 (2026-10-14): webCC 운영 서버(Z: = \\222.108.98.193\webcc)로 배포하는 스크립트.
:: CCSFG 에서 실행하면 webCC 운영 프론트엔드가 CCSFG 것으로 덮어써진다. CCSFG 신규 서버용으로 다시 만들 때까지 실행 금지.
echo [CCSFG] 이 배포 스크립트는 webCC 운영 서버 대상이라 차단되어 있습니다. (docs/ccsfg-spec.md 9장)
pause
exit /b 1
chcp 65001 > nul
title webCC 프론트엔드 변경분 강제 추출 스크립트

:: [설정 변수]
set SERVER_DIST_PATH=Z:\frontend\dist
set SERVER_SRC_PATH=Z:\frontend\src_backup
set BACKUP_ROOT=Z:\frontend\archive\src_history

:: 날짜/시간 폴더명
set TIMESTAMP=%date:-=%_%time:~0,2%%time:~3,2%
set TIMESTAMP=%TIMESTAMP: =0%
set SRC_BACKUP_PATH=%BACKUP_ROOT%\%TIMESTAMP%

echo ==========================================
echo [1/4] React 빌드 시작
echo ==========================================
call npm run build
if %ERRORLEVEL% neq 0 goto end

echo.
echo ==========================================
echo [2/4] 서버 dist 폴더 초기화
echo ==========================================
if exist "%SERVER_DIST_PATH%" rd /s /q "%SERVER_DIST_PATH%"
mkdir "%SERVER_DIST_PATH%"

echo.
echo ==========================================
echo [3/4] 새 빌드 파일 배포
echo ==========================================
xcopy /s /e /y ".\dist\*" "%SERVER_DIST_PATH%\"

echo.
echo ==========================================
echo [4/4] 변경된 소스 파일만 추출하여 백업
echo ==========================================

:: 서버 src_backup이 아예 없으면 = 최초 배포 → 전체를 백업
if not exist "%SERVER_SRC_PATH%" (
    echo [정보] 서버에 기준 소스가 없습니다. 전체 소스를 백업합니다.
    if not exist "%SRC_BACKUP_PATH%" mkdir "%SRC_BACKUP_PATH%"
    xcopy /s /e /y ".\src\*" "%SRC_BACKUP_PATH%\"
    goto sync_baseline
)

:: ──────────────────────────────────────────────
:: PowerShell로 변경분 추출
:: - bat의 경로 치환/파싱 문제를 완전히 회피
:: - 로컬 src vs 서버 src_backup 파일별 비교
:: - 신규이거나 크기/시간이 다른 파일만 백업 폴더에 복사
:: ──────────────────────────────────────────────
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$src = (Resolve-Path '.\src').Path;" ^
  "$ref = '%SERVER_SRC_PATH%';" ^
  "$bak = '%SRC_BACKUP_PATH%';" ^
  "$count = 0;" ^
  "Get-ChildItem -Path $src -Recurse -File | ForEach-Object {" ^
  "  $rel = $_.FullName.Substring($src.Length + 1);" ^
  "  $refFile = Join-Path $ref $rel;" ^
  "  $changed = $false;" ^
  "  if (-not (Test-Path $refFile)) { $changed = $true }" ^
  "  else {" ^
  "    $r = Get-Item $refFile;" ^
  "    if ($_.Length -ne $r.Length -or [Math]::Abs(($_.LastWriteTime - $r.LastWriteTime).TotalSeconds) -gt 2) { $changed = $true }" ^
  "  }" ^
  "  if ($changed) {" ^
  "    $dest = Join-Path $bak $rel;" ^
  "    $dir = Split-Path $dest -Parent;" ^
  "    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }" ^
  "    Copy-Item $_.FullName -Destination $dest -Force;" ^
  "    Write-Host ('  변경: ' + $rel);" ^
  "    $count++;" ^
  "  }" ^
  "};" ^
  "if ($count -eq 0) { Write-Host '[정보] 변경된 파일이 없습니다.' }" ^
  "else { Write-Host ('백업 완료: ' + $count + '개 파일 -> ' + $bak) }"

:sync_baseline
echo.
echo 서버 기준 소스를 현재 상태로 동기화 중...
robocopy ".\src" "%SERVER_SRC_PATH%" /e /mir /fft /njh /njs /ndl /nc /ns

echo.
echo ==========================================
set DONE_TIME=%time:~0,2%:%time:~3,2%:%time:~6,2%
set DONE_TIME=%DONE_TIME: =0%
echo 모든 작업 완료! [완료: %DONE_TIME%]
echo ==========================================

:end
pause