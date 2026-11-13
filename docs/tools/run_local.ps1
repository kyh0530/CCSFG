# [CCSFG] 개발 PC 로컬 확인용 — 백엔드(8000) + 화면(5173) 을 창 두 개로 띄운다 (2026-11-10 사용자 지시: 로컬 확인 후 서버 적용)
# 실행: E:\PROJECTS\CCSFG\로컬실행.bat 더블클릭  (또는 powershell -ExecutionPolicy Bypass -File E:\PROJECTS\CCSFG\docs\tools\run_local.ps1)
# 이미 떠 있는 쪽은 다시 띄우지 않는다. 끄기: 각 창에서 Ctrl+C 또는 창 닫기
# ⚠ 로컬 백엔드도 backend\.env 의 DB(지금 CC1 = 운영)에 붙는다 → 저장 테스트는 SFGTEST 본사·테스트 매장으로만
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$url = 'http://localhost:5173/ccsfg/'

function Test-Port($port) {
    try { return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop) } catch { return $false }
}

if (Test-Port 8000) {
    Write-Host '백엔드(8000)는 이미 실행 중 — 그대로 씁니다.'
} else {
    Write-Host '백엔드(8000) 시작 …'
    Start-Process powershell -ArgumentList '-NoExit', '-Command',
        "`$host.UI.RawUI.WindowTitle='CCSFG 백엔드 8000'; Set-Location '$root\backend'; .\venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload"
}

if (Test-Port 5173) {
    Write-Host '화면(5173)은 이미 실행 중 — 그대로 씁니다.'
} else {
    Write-Host '화면(5173) 시작 …'
    Start-Process powershell -ArgumentList '-NoExit', '-Command',
        "`$host.UI.RawUI.WindowTitle='CCSFG 화면 5173'; Set-Location '$root\frontend'; npm run dev"
}

# 화면 서버가 뜰 때까지 기다렸다가 브라우저 열기 (최대 60초)
for ($i = 0; $i -lt 30 -and -not (Test-Port 5173); $i++) { Start-Sleep -Seconds 2 }
if (Test-Port 5173) {
    Start-Process $url
    Write-Host "열기: $url"
} else {
    Write-Host '화면 서버가 아직 안 떴습니다. "CCSFG 화면 5173" 창의 메시지를 확인하세요.'
}
Write-Host '※ 로컬도 운영 DB(CC1)에 붙습니다 — 저장 테스트는 SFGTEST 로만.'
