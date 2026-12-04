"""
client_error_db.py  -  [CCSFG 2026-12-03] 화면 오류 자동 기록 (저장소: 서버 파일, 센터 DB 를 쓰지 않음)

화면에서 난 오류(화면 그리다 멈춤·스크립트 오류·오류 창)를 backend/logs/client_errors.jsonl 에 한 줄씩 남긴다.
  - 파일이 5MB 를 넘으면 .1 → .2 → .3 으로 밀고 새 파일 (최대 약 20MB)
  - 같은 계정·같은 화면·같은 내용은 60초 안에 한 번만, 계정당 1분에 30건까지 (오류가 반복될 때 파일이 불어나지 않게)
  - 읽기는 주인 계정만(라우터) — 최근 것부터
사용: client_error_router.py (POST /api/client-error/log · GET /api/client-error/list)
"""

import json
import os
import threading
import time
from datetime import datetime

_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs")
_FILE = os.path.join(_DIR, "client_errors.jsonl")
_MAX_BYTES = 5 * 1024 * 1024
_KEEP = 3
_lock = threading.Lock()
_recent = {}          # (user, screen, message) -> 마지막 기록 시각
_per_user = {}        # user -> [기록 시각…] (1분 창)

LIMITS = {"kind": 20, "screen": 80, "screen_nm": 80, "message": 1500, "stack": 4000, "url": 300, "ua": 300, "detail": 1500}


def _cut(v, n):
    s = "" if v is None else str(v)
    return s if len(s) <= n else s[:n] + "…"


def _rotate():
    if not os.path.exists(_FILE) or os.path.getsize(_FILE) < _MAX_BYTES:
        return
    for i in range(_KEEP, 0, -1):
        src = _FILE if i == 1 else f"{_FILE}.{i - 1}"
        dst = f"{_FILE}.{i}"
        if os.path.exists(src):
            if os.path.exists(dst):
                os.remove(dst)
            os.replace(src, dst)


def write(session: dict, body: dict, client_ip: str) -> bool:
    """한 건 기록. 같은 내용 반복·너무 많으면 False(무시)."""
    user = str(session.get("username", ""))
    rec = {k: _cut(body.get(k), n) for k, n in LIMITS.items()}
    now = time.time()
    key = (user, rec["screen"], rec["message"][:300])
    with _lock:
        if now - _recent.get(key, 0) < 60:
            return False
        win = [t for t in _per_user.get(user, []) if now - t < 60]
        if len(win) >= 30:
            _per_user[user] = win
            return False
        win.append(now)
        _per_user[user] = win
        _recent[key] = now
        if len(_recent) > 5000:          # 오래된 것 정리
            for k in [k for k, t in _recent.items() if now - t > 600]:
                _recent.pop(k, None)
        rec.update({
            "ts": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "user": user,
            "user_nm": _cut(session.get("ccu_nm"), 40),
            "auth_type": _cut(session.get("auth_type"), 20),
            "h_id": _cut(session.get("h_id"), 10), "s_id": _cut(session.get("s_id"), 10),
            "shop_id": _cut(session.get("shop_id"), 10), "cc_id": _cut(session.get("cc_id"), 10),
            "ip": _cut(client_ip, 45),
        })
        os.makedirs(_DIR, exist_ok=True)
        _rotate()
        with open(_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return True


def read(limit: int = 500, kw: str = "", days: int = 30) -> list:
    """최근 것부터 limit 건. kw 는 계정·화면·내용에서 찾기, days 일 안의 것만."""
    kw = (kw or "").strip().lower()
    since = datetime.fromtimestamp(time.time() - days * 86400).strftime("%Y-%m-%d %H:%M:%S") if days > 0 else ""
    out = []
    files = [_FILE] + [f"{_FILE}.{i}" for i in range(1, _KEEP + 1)]
    for path in files:
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8", errors="replace") as f:
            lines = f.readlines()
        for line in reversed(lines):
            try:
                r = json.loads(line)
            except Exception:
                continue
            if since and r.get("ts", "") < since:
                return out
            if kw and kw not in " ".join(str(r.get(k, "")) for k in ("user", "user_nm", "screen", "screen_nm", "message", "h_id", "shop_id")).lower():
                continue
            out.append(r)
            if len(out) >= limit:
                return out
    return out
