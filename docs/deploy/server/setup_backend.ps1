# =============================================================
# CCSFG 백엔드 설치 (실서버에서 실행)  [2026-11-09]
# -------------------------------------------------------------
# 배포 묶음을 D:\CCSFG 에 푼 뒤 관리자 PowerShell 에서:
#   powershell -ExecutionPolicy Bypass -File D:\CCSFG\server\setup_backend.ps1
# 하는 일 (처음 한 번 + requirements.txt 가 바뀌었을 때)
#   1) Python 3.12 확인 (개발 PC 와 같은 버전 — 패키지 버전이 3.12 에서 확인됨)
#   2) ODBC Driver 17 for SQL Server 확인 (SQL Server 2008 접속용)
#   3) backend\venv 만들기 → 패키지 설치
#   4) .env 있는지 확인 (없으면 .env.example 을 복사해 두고 멈춤 — 값은 직접 채운다)
#   5) 프로그램을 불러와 보기 (DB 에 접속하지 않음)
# =============================================================
param([string]$Root = 'D:\CCSFG')
$ErrorActionPreference = 'Stop'
$be = Join-Path $Root 'backend'
if (-not (Test-Path (Join-Path $be 'main.py'))) { throw "$be\main.py 없음 — 배포 묶음을 $Root 에 풀었는지 확인" }

Write-Host '1/5 Python 3.12 확인 …'
$py = $null
try { $v = (& py -3.12 --version) 2>&1; if ($LASTEXITCODE -eq 0) { $py = 'py312' } } catch { }
if (-not $py) {
    throw ("Python 3.12 가 없습니다. python.org 에서 3.12.x (64-bit) 설치 — 설치 화면에서 'Install for all users' 체크.`n" +
           "  (지금 있는 3.14 는 사용자 폴더 설치라 서비스로 돌릴 때 문제가 될 수 있고, 패키지 버전 확인을 3.12 로 했습니다)")
}
Write-Host "  $v"

Write-Host '2/5 ODBC Driver 17 확인 …'
$odbc = Get-OdbcDriver -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'ODBC Driver 17 for SQL Server' -and $_.Platform -eq '64-bit' }
if (-not $odbc) { throw "ODBC Driver 17 for SQL Server (x64) 가 없습니다. Microsoft 다운로드 센터에서 'ODBC Driver 17 for SQL Server' 설치 후 다시 실행" }
Write-Host '  있음'

Write-Host '3/5 venv · 패키지 설치 …'
$venvPy = Join-Path $be 'venv\Scripts\python.exe'
if (-not (Test-Path $venvPy)) { & py -3.12 -m venv (Join-Path $be 'venv'); if ($LASTEXITCODE -ne 0) { throw 'venv 만들기 실패' } }
& $venvPy -m pip install --upgrade pip
& $venvPy -m pip install -r (Join-Path $be 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw '패키지 설치 실패 — 인터넷(pypi.org) 접속 확인' }

Write-Host '4/5 .env 확인 …'
$envFile = Join-Path $be '.env'
if (-not (Test-Path $envFile)) {
    # BOM 붙은 UTF-8 로 — 서버 메모장(ANSI 기본)에서 한글 설명이 깨지지 않게 (main.py 는 utf-8-sig 로 읽음)
    $t = [IO.File]::ReadAllText((Join-Path $be '.env.example'), [Text.UTF8Encoding]::new($false))
    [IO.File]::WriteAllText($envFile, $t, [Text.UTF8Encoding]::new($true))
    Write-Host "  .env 가 없어 .env.example 을 복사했습니다 → $envFile"
    Write-Host '  메모장으로 열어 인증 DB·CC1 연결 문자열 두 줄을 채운 뒤 이 스크립트를 다시 실행하세요.'
    exit 1
}
# 마스터 비밀번호(WEBCC_MASTER_PASSWORD)는 비워 두면 프로그램 기본값 — 개발 PC 와 같음, 필수 아님
$need = 'WEBCC_AUTH_DB_CONN_STR', 'WEBCC_CENTER_DB_CONN_STR_CC1'
$txt = Get-Content $envFile -Encoding UTF8
$empty = $need | Where-Object { $k = $_; -not ($txt | Where-Object { $_ -match "^$k=\S" }) }
if ($empty) { throw ".env 에 값이 비어 있음: $($empty -join ', ')" }
Write-Host '  필수 값 있음 (값은 표시하지 않음)'

Write-Host '5/5 프로그램 불러오기 확인 …'
Push-Location $be
try { & $venvPy -c "import main; print('불러오기 정상')"; if ($LASTEXITCODE -ne 0) { throw 'main.py 불러오기 실패 — 위 오류 확인' } } finally { Pop-Location }
Write-Host ''
Write-Host "설치 완료. 다음: $Root\server\run_backend.bat 로 실행해 보고, 되면 서비스로 등록 (docs\deploy\서버_설치_순서.md)"
