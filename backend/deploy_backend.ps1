# WebCC 자동 배포 스크립트 (robocopy 사용)
chcp 65001 | Out-Null
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$serverIP = "222.108.98.193"
$username = "$serverIP\cubetech2014"
$password = ConvertTo-SecureString "kim&park0821" -AsPlainText -Force
$cred = New-Object System.Management.Automation.PSCredential($username, $password)

$localSource = "H:\webCC\backend"
$networkDrive = "Z:\backend"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  WebCC 자동 배포 시작" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

try {
    # 네트워크 드라이브 확인
    if (-not (Test-Path "Z:\")) {
        Write-Host "네트워크 드라이브 연결 중..." -ForegroundColor Yellow
        net use Z: "\\$serverIP\webcc" "kim^&park0821" /user:cubetech2014
    }

    # 서비스 중지
    Write-Host "[1/3] 서비스 중지 중..." -ForegroundColor Yellow
    $session = New-PSSession -ComputerName $serverIP -Credential $cred -Authentication Negotiate
    Invoke-Command -Session $session -ScriptBlock {
        & "D:\webcc\backend\python-service.exe" stop
        Start-Sleep -Seconds 2
    }
    Write-Host "OK 서비스 중지 완료" -ForegroundColor Green
    Write-Host ""

    # 파일 복사
    Write-Host "[2/3] 파일 복사 중..." -ForegroundColor Yellow
    
    # 백업 (복사 대상 파일만 백업)
    $backupRoot = "Z:\backup"
    if (-not (Test-Path $backupRoot)) {
        New-Item -Path $backupRoot -ItemType Directory | Out-Null
    }
    $existing = Get-ChildItem -Path $backupRoot -Directory -Filter "backup_*" | 
        Where-Object { $_.Name -match '^backup_(\d+)_' } |
        ForEach-Object { [int]($_.Name -replace '^backup_(\d+)_.*', '$1') } |
        Sort-Object -Descending | Select-Object -First 1
    $nextNum = if ($existing) { $existing + 1 } else { 1 }
    $backupFolder = Join-Path $backupRoot "backup_$($nextNum.ToString('D3'))_$(Get-Date -Format 'yyyyMMdd_HHmmss')"
    Write-Host "  백업 생성 중: $backupFolder" -ForegroundColor Gray
    robocopy $networkDrive $backupFolder *.py *.txt *.example /E /XD __pycache__ .git .venv venv node_modules /XX /NFL /NDL /NJH /NJS /R:1 /W:1 | Out-Null
    
    # 복사
    robocopy $localSource $networkDrive *.py *.txt *.example /E /XD __pycache__ .git .venv venv node_modules
    
    Write-Host "OK 파일 복사 완료" -ForegroundColor Green
    Write-Host ""

    # 서비스 시작
    Write-Host "[3/3] 서비스 시작 중..." -ForegroundColor Yellow
    Invoke-Command -Session $session -ScriptBlock {
        & "D:\webcc\backend\python-service.exe" start
        Start-Sleep -Seconds 3
        & "D:\webcc\backend\python-service.exe" status
    }
    Write-Host "OK 서비스 시작 완료" -ForegroundColor Green
    Write-Host ""

    Write-Host "========================================" -ForegroundColor Green
    Write-Host "  배포 완료!" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green

} catch {
    Write-Host "배포 실패: $_" -ForegroundColor Red
    exit 1
} finally {
    if ($session) {
        Remove-PSSession $session
    }
}