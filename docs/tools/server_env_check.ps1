# =============================================================
# CCSFG 실서버 환경 점검 (읽기 전용)  [2026-11-09]
# -------------------------------------------------------------
# 실서버에서 실행해 결과 파일을 개발 쪽에 전달 → 배포 묶음·.env 템플릿·Nginx 설정을 그 서버에 맞춰 만든다.
#  · 아무것도 설치·변경·삭제하지 않는다 (조회만)
#  · 비밀번호·API 키·환경변수 값은 모으지 않는다
#  · DB 는 접속(포트 열림)만 확인한다 — 로그인·조회 안 함
# 실행 (PowerShell, 관리자 권한이면 서비스·방화벽 정보가 더 나옴):
#   powershell -ExecutionPolicy Bypass -File server_env_check.ps1
# 결과: 바탕화면 ccsfg_server_env.txt  (1~2분 걸림 — 방화벽 규칙 확인이 느림)
# =============================================================
param(
    [string[]]$DbHosts = @('cc1.cube-tech.co.kr:1198', 'accdt.cube-tech.co.kr:1198'),   # CC1 센터 DB · 인증 DB
    [string]$OutFile = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ccsfg_server_env.txt')
)

$ErrorActionPreference = 'Continue'
$lines = New-Object System.Collections.Generic.List[string]
function Add([string]$s) { $lines.Add($s) }
function Sec([string]$t) { Write-Host ('확인 중: ' + $t + ' …'); Add ''; Add ('== ' + $t + ' ' + ('=' * [Math]::Max(3, 50 - $t.Length))) }
function Try-Run([scriptblock]$b) { try { & $b } catch { Add ('  (확인 실패: ' + $_.Exception.Message + ')') } }

Add ('CCSFG 실서버 환경 점검 · ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
Add ('컴퓨터 이름: ' + $env:COMPUTERNAME)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Add ('관리자 권한 실행: ' + $isAdmin)

Sec 'Windows'
Try-Run {
    $os = Get-CimInstance Win32_OperatingSystem
    Add ('  ' + $os.Caption + ' / 버전 ' + $os.Version + ' / ' + $os.OSArchitecture)
    Add ('  메모리 ' + [Math]::Round($os.TotalVisibleMemorySize / 1MB, 1) + ' GB')
    Add ('  CPU ' + ((Get-CimInstance Win32_Processor | Select-Object -First 1).Name))
}
Try-Run { Add ('  시간대: ' + (Get-TimeZone).Id) }
Try-Run {
    $acp = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Nls\CodePage').ACP
    Add ('  코드페이지(ACP): ' + $acp + '   ← 949 면 한글 cp949, 65001 이면 UTF-8 설정')
}
Try-Run { Add ('  시스템 로캘: ' + (Get-WinSystemLocale).Name) }

Sec '드라이브'
Try-Run {
    Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
        Add ('  ' + $_.DeviceID + '  전체 ' + [Math]::Round($_.Size / 1GB) + ' GB / 남음 ' + [Math]::Round($_.FreeSpace / 1GB) + ' GB')
    }
}

Sec 'Python'
Try-Run {
    $py = Get-Command py -ErrorAction SilentlyContinue
    if ($py) { Add '  py 런처 설치 목록:'; (& py -0p 2>&1) | ForEach-Object { Add ('    ' + $_) } } else { Add '  py 런처 없음' }
}
Try-Run {
    $found = Get-Command python -All -ErrorAction SilentlyContinue
    if ($found) { $found | ForEach-Object { Add ('  python: ' + $_.Source + '  → ' + ((& $_.Source --version 2>&1) -join ' ')) } } else { Add '  PATH 에 python 없음' }
}

Sec 'ODBC 드라이버 (SQL Server)'
Try-Run {
    $d = Get-OdbcDriver -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*SQL Server*' } | Select-Object -ExpandProperty Name -Unique
    if ($d) { $d | ForEach-Object { Add ('  ' + $_) } } else { Add '  SQL Server ODBC 드라이버 없음  ← ODBC Driver 17 for SQL Server 설치 필요' }
}

Sec 'Nginx · Node · Git · IIS'
Try-Run {
    $cands = @('C:\nginx', 'D:\nginx', 'E:\nginx', 'C:\Program Files\nginx')
    $hit = $cands | Where-Object { Test-Path (Join-Path $_ 'nginx.exe') }
    if ($hit) { $hit | ForEach-Object { Add ('  nginx 폴더: ' + $_ + '  → ' + ((& (Join-Path $_ 'nginx.exe') -v 2>&1) -join ' ')) } } else { Add '  흔한 위치(C:\nginx, D:\nginx …)에 nginx 없음' }
    $np = Get-Process nginx -ErrorAction SilentlyContinue
    Add ('  nginx 실행 중: ' + [bool]$np + $(if ($np) { '  (' + ($np | Select-Object -First 1).Path + ')' } else { '' }))
}
Try-Run { $n = Get-Command node -ErrorAction SilentlyContinue; Add ('  node: ' + $(if ($n) { (& node -v) + '  (서버에는 없어도 됨 — 빌드는 개발 PC)' } else { '없음 (괜찮음 — 빌드는 개발 PC)' })) }
Try-Run { $g = Get-Command git -ErrorAction SilentlyContinue; Add ('  git: ' + $(if ($g) { (& git --version) } else { '없음' })) }
Try-Run { $w3 = Get-Service W3SVC -ErrorAction SilentlyContinue; Add ('  IIS(W3SVC): ' + $(if ($w3) { $w3.Status } else { '없음' })) }

Sec '사용 중인 포트 (80 · 443 · 8000 · 81)'
Try-Run {
    $ports = 80, 443, 8000, 81
    $c = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort }
    if ($c) {
        $c | Sort-Object LocalPort -Unique | ForEach-Object {
            $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
            Add ('  ' + $_.LocalPort + ' ← ' + $(if ($p) { $p.ProcessName } else { 'PID ' + $_.OwningProcess }))
        }
    } else { Add '  모두 비어 있음' }
}

Sec '관련 서비스 (python · nginx · uvicorn · webcc · ccsfg · nssm)'
Try-Run {
    $s = Get-CimInstance Win32_Service | Where-Object { ($_.Name + ' ' + $_.DisplayName + ' ' + $_.PathName) -match 'python|nginx|uvicorn|webcc|ccsfg|nssm' }
    if ($s) { $s | ForEach-Object { Add ('  ' + $_.Name + ' [' + $_.State + '] ' + $_.PathName) } } else { Add '  없음' }
}
Try-Run { $nssm = Get-Command nssm -ErrorAction SilentlyContinue; Add ('  nssm: ' + $(if ($nssm) { $nssm.Source } else { '없음' })) }

Sec 'DB 접속 (포트만 확인, 로그인 안 함)'
foreach ($h in $DbHosts) {
    Try-Run {
        $hostName, $port = $h -split ':'
        $t = Test-NetConnection -ComputerName $hostName -Port ([int]$port) -WarningAction SilentlyContinue
        Add ('  ' + $h + '  → ' + $(if ($t.TcpTestSucceeded) { '접속 됨' } else { '접속 안 됨  ← 방화벽·DB 서버 허용 IP 확인' }) + '  (서버 IP ' + $t.RemoteAddress + ')')
    }
}
Try-Run {
    $ip = (Invoke-RestMethod -Uri 'https://api.ipify.org' -TimeoutSec 5 -ErrorAction Stop)
    Add ('  이 서버의 바깥(공인) IP: ' + $ip + '   ← DB 서버 허용 목록에 필요할 수 있음')
}

Sec '이 서버의 IP'
Try-Run {
    Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
        ForEach-Object { Add ('  ' + $_.InterfaceAlias + ' : ' + $_.IPAddress) }
}

Sec '방화벽'
Try-Run { Get-NetFirewallProfile -ErrorAction SilentlyContinue | ForEach-Object { Add ('  ' + $_.Name + ' 켜짐=' + $_.Enabled) } }
Try-Run {
    $r = Get-NetFirewallRule -Direction Inbound -Enabled True -Action Allow -ErrorAction SilentlyContinue |
        Get-NetFirewallPortFilter -ErrorAction SilentlyContinue | Where-Object { @('80', '443', '8000') -contains [string]$_.LocalPort }
    Add ('  80·443·8000 들어오기 허용 규칙: ' + $(if ($r) { (($r | Select-Object -ExpandProperty LocalPort -Unique) -join ', ') } else { '없음(또는 확인 권한 없음)' }))
}

Sec '인증서 (Nginx 가 쓸 pem 파일 후보)'
Try-Run {
    # 드라이브 전체를 뒤지면 오래 걸려 흔한 폴더만 본다
    $dirs = foreach ($dv in 'C', 'D', 'E') { foreach ($n in 'https', 'ssl', 'cert', 'certs', 'nginx\conf', 'nginx\ssl') { "${dv}:\$n" } }
    $pem = $dirs | Where-Object { Test-Path $_ } | ForEach-Object {
        Get-ChildItem -Path $_ -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.pem', '.crt', '.key', '.pfx' } | Select-Object -ExpandProperty FullName
    }
    if ($pem) { $pem | ForEach-Object { Add ('  ' + $_) } } else { Add '  C·D·E 의 https·ssl·cert·nginx\conf 폴더에 인증서 파일 없음' }
}

Sec '기존 CCSFG·webCC 폴더'
foreach ($p in @('C:\CCSFG', 'D:\CCSFG', 'E:\CCSFG', 'C:\webcc', 'D:\webcc')) {
    if (Test-Path $p) { Add ('  있음: ' + $p + '  (' + ((Get-ChildItem $p -ErrorAction SilentlyContinue | Select-Object -First 8 -ExpandProperty Name) -join ', ') + ')') }
}

Add ''
Add '== 끝 — 이 파일 내용을 그대로 붙여 넣어 주세요. (비밀번호·키 값은 들어 있지 않습니다)'
$lines | Out-File -FilePath $OutFile -Encoding utf8
Write-Host ('결과 파일: ' + $OutFile)
