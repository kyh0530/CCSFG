# copy_backup.ps1 - DB 백업 파일을 다른 장비로 복사 (작업 스케줄러가 매일 06:30 실행)
# 결과는 같은 폴더의 copy_backup.log 에 남는다. 마지막 줄이 '성공' 이면 정상.
param(
    [string]$From = 'E:\backup\DATABASE',
    [string]$To   = '\\백업장비IP\ccsfg_backup',   # <- 실제 주소로 바꾸기
    [int]$KeepDays = 7
)
$log = Join-Path $PSScriptRoot 'copy_backup.log'
function Write-CopyLog($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m" | Tee-Object -FilePath $log -Append }
try {
    if (-not (Test-Path $To)) { throw "복사할 곳에 연결할 수 없습니다: $To" }
    $new = Get-ChildItem $From -Filter 'CUBECENTER_backup_*.bak' -File | Sort-Object LastWriteTime | Select-Object -Last 1
    if (-not $new) { throw "백업 파일이 없습니다: $From" }
    if ($new.LastWriteTime -lt (Get-Date).AddHours(-26)) { throw "오늘 백업이 없습니다. 마지막 백업: $($new.Name)" }
    Write-CopyLog "복사 시작 $($new.Name) ($([math]::Round($new.Length/1GB,1))GB)"
    robocopy $From $To $new.Name /J /R:3 /W:60 /NP /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "복사 실패 (robocopy $LASTEXITCODE)" }
    $copied = Get-Item (Join-Path $To $new.Name)
    if ($copied.Length -ne $new.Length) { throw '복사한 파일 크기가 원본과 다릅니다' }
    # 복사가 성공했을 때만 오래된 것을 지운다
    Get-ChildItem $To -Filter 'CUBECENTER_backup_*.bak' -File | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } |
        ForEach-Object { Remove-Item $_.FullName -Force; Write-CopyLog "오래된 파일 삭제 $($_.Name)" }
    Write-CopyLog '성공'
    exit 0
} catch {
    Write-CopyLog "실패: $($_.Exception.Message)"
    exit 1
}