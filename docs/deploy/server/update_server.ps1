# =============================================================
# CCSFG 서버 업데이트 (실서버 SERVER247-59 에서 실행)  [2026-12-04]
# -------------------------------------------------------------
# 서버_설치_순서.md 2장 '업데이트' 를 한 번에 한다.
# 쓰는 법:
#   1) 배포 zip 을 E:\kyh 에 복사 → 그 자리에 압축 풀기 → E:\kyh\ccsfg_<날짜_시각>\
#   2) 간단히: E:\kyh\ccsfg_<날짜_시각>\server\update_server.bat 더블클릭 → [예] (관리자 권한으로 이 스크립트를 실행, 2026-12-14)
#      또는 관리자 PowerShell 에서 (폴더 이름은 실제 이름으로):
#        powershell -ExecutionPolicy Bypass -File E:\kyh\ccsfg_<날짜_시각>\server\update_server.ps1
#      화면만 바뀌었으면 끝에 -FrontOnly (백엔드를 끄지 않고 frontend\dist 만 바꿈)
# 하는 일
#   1/6 묶음·대상 폴더 확인 (E:\CCSFG\backend\.env 가 있어야 진행)
#   2/6 백엔드 끄기 — 작업 'CCSFG-Backend' 멈춤 + 8100 포트 주인만 끔 (다른 python 은 건드리지 않음, 2026-11-18 502 사고)
#   3/6 프로그램 복사 — robocopy /E (.env·venv·logs 는 묶음에 없어 그대로)
#   4/6 화면 복사 — robocopy /MIR 은 frontend\dist 에만
#   5/6 requirements.txt 가 바뀌었으면 setup_backend.ps1 로 패키지 설치
#   6/6 백엔드 켜기 → /api/health 가 healthy 일 때까지 최대 90초 기다림
# =============================================================
param(
    [string]$Target = 'E:\CCSFG',
    [switch]$FrontOnly
)
$ErrorActionPreference = 'Stop'
$src = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$taskName = 'CCSFG-Backend'
$port = 8100

function Invoke-Robo([string]$from, [string]$to, [string[]]$opts) {
    & robocopy $from $to @opts /R:2 /W:2 /NFL /NDL /NP /NJH | Out-Host
    if ($LASTEXITCODE -ge 8) { throw "복사 실패 (robocopy 코드 $LASTEXITCODE): $from → $to" }
}

function Test-Health {
    try {
        $r = Invoke-WebRequest "http://127.0.0.1:$port/api/health" -UseBasicParsing -TimeoutSec 5
        return ($r.Content -match 'healthy')
    } catch { return $false }
}

# 1) 확인
Write-Host "1/6 확인 … 묶음 $src → 대상 $Target"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw '관리자 PowerShell 에서 실행하세요 (시작 메뉴 → PowerShell 오른쪽 버튼 → 관리자 권한으로 실행)' }
if (-not (Test-Path (Join-Path $src 'backend\main.py')))          { throw "$src\backend\main.py 없음 — 배포 zip 을 푼 폴더의 server\update_server.ps1 을 실행하세요" }
if (-not (Test-Path (Join-Path $src 'frontend\dist\index.html'))) { throw "$src\frontend\dist\index.html 없음 — 배포 묶음이 완전하지 않습니다" }
if (-not (Test-Path (Join-Path $Target 'backend\.env')))          { throw "$Target\backend\.env 없음 — 대상 폴더가 맞는지 확인하세요 (처음 설치는 setup_backend.ps1)" }
if ((Resolve-Path $Target).Path.TrimEnd('\') -eq $src.TrimEnd('\')) { throw '묶음 폴더와 대상 폴더가 같습니다 — 묶음은 E:\kyh 에 풀어 주세요' }

$distSrc = Join-Path $src 'frontend\dist'
$distDst = Join-Path $Target 'frontend\dist'

if ($FrontOnly) {
    Write-Host '화면만 바꿉니다 (백엔드는 그대로) …'
    Invoke-Robo $distSrc $distDst @('/MIR')
    Write-Host ''
    Write-Host '완료: 화면만 바꿨습니다. 브라우저에서 Ctrl+F5 로 확인하세요.' -ForegroundColor Green
    return
}

$reqSrc = Join-Path $src 'backend\requirements.txt'
$reqDst = Join-Path $Target 'backend\requirements.txt'
$reqChanged = (Test-Path $reqSrc) -and (-not (Test-Path $reqDst) -or (Get-FileHash $reqSrc).Hash -ne (Get-FileHash $reqDst).Hash)

# 2) 끄기
Write-Host "2/6 백엔드 끄기 … (작업 $taskName · 포트 $port)"
try { Stop-ScheduledTask -TaskName $taskName -ErrorAction Stop } catch { Write-Host "  작업 멈춤 건너뜀: $($_.Exception.Message)" }
Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Write-Host "  포트 $port 주인 프로세스 $($_.OwningProcess) 끔"; Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
for ($i = 0; $i -lt 20; $i++) {
    if (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 500
}
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "포트 $port 가 아직 열려 있습니다 — 다시 실행해 보세요" }

# 3) 프로그램 복사 (dist 는 4번에서 /MIR)
Write-Host '3/6 프로그램 복사 …'
Invoke-Robo $src $Target @('/E', '/XD', $distSrc)

# 4) 화면 복사 — /MIR 은 여기만 (E:\CCSFG 전체에 쓰면 .env·venv 가 지워짐)
Write-Host '4/6 화면 복사 …'
Invoke-Robo $distSrc $distDst @('/MIR')

# 5) 패키지
if ($reqChanged) {
    Write-Host '5/6 requirements.txt 가 바뀌어 패키지 설치 …'
    & powershell -ExecutionPolicy Bypass -File (Join-Path $Target 'server\setup_backend.ps1') -Root $Target
    if ($LASTEXITCODE -ne 0) { throw '패키지 설치 실패 — 위 메시지 확인 후 setup_backend.ps1 을 다시 실행하고 작업 CCSFG-Backend 를 시작하세요' }
} else {
    Write-Host '5/6 패키지 변경 없음 — 건너뜀'
}

# 6) 켜기
Write-Host '6/6 백엔드 켜기 …'
Start-ScheduledTask -TaskName $taskName
$ok = $false
for ($i = 0; $i -lt 45; $i++) {
    Start-Sleep -Seconds 2
    if (Test-Health) { $ok = $true; break }
}
Write-Host ''
if ($ok) {
    Write-Host '완료: 백엔드가 정상으로 켜졌습니다 (healthy). 브라우저에서 Ctrl+F5 로 확인하세요.' -ForegroundColor Green
} else {
    Write-Host "확인 필요: 90초 안에 백엔드가 응답하지 않았습니다." -ForegroundColor Red
    Write-Host "  기록 보기: Get-Content $Target\backend\logs\service.log -Tail 40"
    Write-Host "  다시 켜기: 이 스크립트를 한 번 더 실행"
    exit 1
}
