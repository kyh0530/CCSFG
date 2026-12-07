# =============================================================
# CCSFG 날씨 자동 수집 예약 등록 (실서버 SERVER247-59 에서 한 번만 실행)  [2026-12-07]
# -------------------------------------------------------------
# 센터 DB 날씨(SYS_WEATHER_DAILY)가 2026-11-15 에서 멈춰 CCSFG 서버가 직접 모은다.
# 쓰는 법 (관리자 PowerShell, 배포 묶음을 E:\CCSFG 에 넣은 뒤):
#   powershell -ExecutionPolicy Bypass -File E:\kyh\ccsfg_<날짜_시각>\server\weather_task.ps1 -Fill 20261116
#     -Fill  : 등록 뒤 그 날짜 ~ 어제 빠진 날씨를 한 번 채운다 (처음 한 번만, 빼면 등록만)
# 하는 일
#   1/3 확인 — E:\CCSFG\backend\weather_collector.py · venv · .env 의 기상청 키 2개(값은 보이지 않음)
#   2/3 작업 'CCSFG-Weather' 등록 (SYSTEM, 매일 06:10 · 10:00 · 17:00) — 이미 있으면 바꿔 씀
#   3/3 (-Fill) 빠진 날 채우기 → 기록은 E:\CCSFG\backend\logs\weather_collector.log
# 저장할 센터: .env WEBCC_WEATHER_CENTER_IDS (비우면 WEBCC_CENTER_IDS 전부) — 아래 1/3 에 이름이 나온다
# =============================================================
param(
    [string]$Target = 'E:\CCSFG',
    [string]$Fill = ''
)
$ErrorActionPreference = 'Stop'
$taskName = 'CCSFG-Weather'
$be = Join-Path $Target 'backend'
$py = Join-Path $be 'venv\Scripts\python.exe'
$script = Join-Path $be 'weather_collector.py'
$envFile = Join-Path $be '.env'

Write-Host "1/3 확인 … $be"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw '관리자 PowerShell 에서 실행하세요' }
foreach ($f in @($py, $script, $envFile)) { if (-not (Test-Path $f)) { throw "$f 없음 — 먼저 update_server.ps1 로 배포하세요" } }

$envVals = @{}
foreach ($line in Get-Content $envFile -Encoding UTF8) {
    if ($line -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$') { $envVals[$Matches[1]] = $Matches[2].Trim().Trim('"') }
}
foreach ($k in @('WEBCC_WEATHER_API_KEY', 'WEBCC_WEATHER_FCST_API_KEY')) {
    if (-not $envVals[$k]) { throw ".env 에 $k 가 비어 있습니다 — 개발 PC backend\.env 의 같은 줄을 서버 .env 에 넣어 주세요" }
}
$centers = $envVals['WEBCC_WEATHER_CENTER_IDS']
if (-not $centers) { $centers = $envVals['WEBCC_CENTER_IDS'] }
if (-not $centers) { throw '.env 에 WEBCC_CENTER_IDS 가 없습니다' }
Write-Host "   기상청 키 2개 있음 · 저장할 센터: $centers"

Write-Host "2/3 작업 '$taskName' 등록 (매일 06:10 · 10:00 · 17:00) …"
$action = New-ScheduledTaskAction -Execute $py -Argument "`"$script`"" -WorkingDirectory $be
$triggers = @(
    (New-ScheduledTaskTrigger -Daily -At '06:10'),
    (New-ScheduledTaskTrigger -Daily -At '10:00'),
    (New-ScheduledTaskTrigger -Daily -At '17:00')
)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "   등록됨 — 확인: Get-ScheduledTask $taskName | Get-ScheduledTaskInfo"

if ($Fill) {
    if ($Fill -notmatch '^\d{8}$') { throw '-Fill 은 20261116 처럼 8자리 날짜' }
    $end = (Get-Date).AddDays(-1).ToString('yyyyMMdd')
    Write-Host "3/3 빠진 날씨 채우기 $Fill ~ $end …"
    Push-Location $be
    try { & $py $script --start $Fill --end $end } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "채우기 실패 (코드 $LASTEXITCODE) — $be\logs\weather_collector.log 확인" }
} else {
    Write-Host '3/3 채우기 건너뜀 (-Fill 없음)'
}
Write-Host ''
Write-Host "완료: 날씨 자동 수집을 등록했습니다. 기록: $be\logs\weather_collector.log" -ForegroundColor Green
