# =============================================================
# CCSFG 배포 묶음 만들기 (개발 PC 에서 실행)  [2026-11-09]
# -------------------------------------------------------------
# 결과: E:\PROJECTS\CCSFG\release\ccsfg_<날짜_시각>\  + 같은 이름 .zip
#   backend\         *.py · requirements*.txt · .env.example   (PB 원본 .srd · venv · .env · logs · webCC 배포 스크립트 제외)
#   frontend\dist\   화면 빌드 결과 (npm run build — 매뉴얼 메뉴 목록도 이때 생성)
#   server\          서버에서 쓰는 스크립트 (docs\deploy\server\*)
# 서버 접속 정보·비밀번호는 다루지 않는다 — 만든 zip 을 서버로 옮기는 것은 사용자가 한다.
# 실행 (PowerShell):
#   powershell -ExecutionPolicy Bypass -File docs\tools\make_release.ps1            # 화면 빌드 포함
#   powershell -ExecutionPolicy Bypass -File docs\tools\make_release.ps1 -SkipBuild # 이미 빌드한 dist 사용
# =============================================================
param(
    [switch]$SkipBuild,
    [string]$OutRoot = ''
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $OutRoot) { $OutRoot = Join-Path $root 'release' }
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'   # 초까지 — 같은 분에 두 번 돌려도 폴더가 겹치지 않게
$dest = Join-Path $OutRoot "ccsfg_$stamp"
Write-Host "배포 묶음: $dest"
Set-Location $root   # 어느 폴더(C:\WINDOWS\system32 등)에서 실행해도 되게 — 프로젝트 폴더 기준으로

# 1) PB 양식 묶음(srd_bundle.py)을 .srd 와 같게 — 운영에는 .srd 를 두지 않고 이 파일만 간다
Write-Host '1/5 PB 양식 묶음 다시 만들기 …'
& (Join-Path $root 'backend\venv\Scripts\python.exe') (Join-Path $root 'docs\tools\sync_pb_srd.py') --bundle
if ($LASTEXITCODE -ne 0) { throw 'srd_bundle 생성 실패' }

# 2) 화면 빌드
if (-not $SkipBuild) {
    Write-Host '2/5 화면 빌드 (npm run build) …'
    Push-Location (Join-Path $root 'frontend')
    try { & npm run build; if ($LASTEXITCODE -ne 0) { throw '화면 빌드 실패' } } finally { Pop-Location }
} else { Write-Host '2/5 화면 빌드 건너뜀 (-SkipBuild)' }
$dist = Join-Path $root 'frontend\dist'
if (-not (Test-Path (Join-Path $dist 'index.html'))) { throw 'frontend\dist\index.html 없음 — 빌드부터 하세요' }

# 3) 백엔드 복사 (robocopy 종료 코드 0~7 = 정상)
Write-Host '3/5 백엔드 복사 …'
New-Item -ItemType Directory -Force $dest | Out-Null
robocopy (Join-Path $root 'backend') (Join-Path $dest 'backend') *.py requirements.txt requirements_ai.txt .env.example `
    /E /XD __pycache__ venv .venv logs srd node_modules /XF deploy_backend.ps1 deploy_backend.bat .env /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "백엔드 복사 실패 (robocopy $LASTEXITCODE)" }

# 4) 화면·서버 스크립트 복사
Write-Host '4/5 화면·서버 스크립트 복사 …'
robocopy $dist (Join-Path $dest 'frontend\dist') /E /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "화면 복사 실패 (robocopy $LASTEXITCODE)" }
robocopy (Join-Path $root 'docs\deploy\server') (Join-Path $dest 'server') /E /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "서버 스크립트 복사 실패 (robocopy $LASTEXITCODE)" }

# 5) 확인 — 들어가면 안 되는 것
$bad = Get-ChildItem $dest -Recurse -File | Where-Object { $_.Extension -eq '.srd' -or $_.Name -eq '.env' -or $_.FullName -match '\\venv\\' }
if ($bad) { $bad | ForEach-Object { Write-Host "  들어가면 안 되는 파일: $($_.FullName)" }; throw '배포 묶음에 PB 원본·.env·venv 가 들어감 — 중단' }
if (-not (Test-Path (Join-Path $dest 'backend\pbdw\srd_bundle.py'))) { throw 'srd_bundle.py 가 없음' }
$commit = (& git -C $root log -1 --format='%h %s' 2>$null)
$dirty = (& git -C $root status --short 2>$null | Measure-Object).Count
"만든 시각 $(Get-Date -Format 'yyyy-MM-dd HH:mm')`r`n커밋 $commit`r`n커밋 안 된 변경 $dirty 개" | Out-File (Join-Path $dest 'RELEASE.txt') -Encoding utf8

Write-Host '5/5 zip 만들기 …'
$zip = "$dest.zip"
Compress-Archive -Path (Join-Path $dest '*') -DestinationPath $zip -Force
$n = (Get-ChildItem $dest -Recurse -File | Measure-Object).Count
Write-Host ''
Write-Host "완료: 파일 $n 개 → $zip"
if ($dirty -gt 0) { Write-Host "※ 커밋 안 된 변경이 $dirty 개 있습니다. 배포한 내용을 git 에 남기려면 커밋하세요." }
