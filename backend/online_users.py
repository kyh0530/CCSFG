"""
online_users.py  -  [CCSFG 2026-12-17 사용자 지시] 지금 웹에 접속한 사람 (주인 계정 화면 DbStatus.jsx [지금 접속자] 탭)

main._sessions(로그인 세션, 서버 메모리)만 읽는다 - DB 를 조회하지 않고 파일에도 남기지 않는다. 백엔드를 다시 켜면 비워진다(모두 다시 로그인).
  mark_login(session, request) : 로그인 때 - 로그인 시각·IP·기기 (main.login · 근태 로그인)
  mark_use(session, request)   : 요청마다 - IP·마지막으로 연 화면 (main._online_mark 미들웨어)
  listing(sessions, timeout, me) : 화면 응답 → GET /api/db-status/online (db_status_router.py, 주인 계정 아니면 403)
IP: 실서버는 Nginx 가 X-Real-IP 로 넘긴다 - 요청이 이 컴퓨터(프록시)에서 온 때만 믿는다(직접 접속이 머리말로 속이지 못하게).
화면: 프론트 fetchUtils 가 모든 요청에 붙이는 X-Page-Id(지금 탭의 메뉴 ID). [SQL 보기]의 X-Screen-Id(주인 계정만)와 별개
"""

import re
import time
from datetime import datetime
from urllib.parse import unquote

IDLE_SEC = 300          # 마지막 사용이 5분 안이면 '사용 중', 넘으면 '쉬는 중' (30분이 지나면 자동 로그아웃 = 목록에서 빠짐)
MAIN = "main"           # 메뉴 탭이 없을 때(메인 화면)
_LOCAL = {"127.0.0.1", "::1"}
_ST = {"A": "관리자", "P": "협력사", "H": "본사", "B": "브랜드", "R": "지사", "S": "매장", "U": "업로드전용", "V": "슈퍼바이저"}
_OWN_SCREENS = {"ccsfg_db_status": "DB 상태", "ccsfg_dev_history": "개발 이력"}
_names: dict = {}     # 권한 이름(_ST)은 CC 사용자 등록 화면(CcUserCretRtv.jsx CCU_ST_MAP)과 같게


def _ip(request) -> str:
    host = request.client.host if request.client else ""
    if host in _LOCAL:
        return (request.headers.get("x-real-ip") or host).strip()[:45]
    return host


def _device(ua: str) -> str:
    ua = ua or ""
    kind = "휴대폰" if re.search(r"Mobi|Android|iPhone", ua) else "태블릿" if "iPad" in ua else "PC"
    for mark, name in (("Edg", "Edge"), ("SamsungBrowser", "삼성 인터넷"), ("Whale", "웨일"), ("Chrome", "Chrome"), ("Firefox", "Firefox"), ("Safari", "Safari")):
        if mark in ua:
            return f"{kind} · {name}"
    return kind


def mark_login(session: dict, request) -> None:
    session["_login_at"] = time.time()
    session["_ip"] = _ip(request)
    session["_device"] = _device(request.headers.get("user-agent", ""))


def mark_use(session: dict, request) -> None:
    session["_ip"] = _ip(request)
    page = request.headers.get("x-page-id")
    if page:
        session["_page"] = unquote(page)[:60]


def _screen_name(page: str) -> str:
    if not page:
        return ""
    if page == MAIN:
        return "메인 화면"
    if not _names:
        from bi_menu import BI_CHILDREN
        from menu_bundle import MENU_ROWS
        _names.update({r[1]: r[2] for r in MENU_ROWS if r[0] == "P"})
        _names.update({c[0]: c[1] for c in BI_CHILDREN})
        _names.update(_OWN_SCREENS)
    return _names.get(page, page)


def _hms(t) -> str:
    return datetime.fromtimestamp(t).strftime("%Y-%m-%d %H:%M:%S") if t else ""


def listing(sessions: dict, timeout: int, me: dict) -> dict:
    """살아 있는 세션만 (마지막 사용 + timeout 안). 세션 토큰은 응답에 넣지 않는다"""
    now = time.time()
    rows = []
    for s in list(sessions.values()):      # 다른 요청이 로그인·로그아웃으로 목록을 바꿀 수 있어 복사해서 돈다
        last = s.get("_last_activity") or 0
        idle = now - last
        if idle > timeout:
            continue
        attend = s.get("role") == "SUSER_ATTEND"
        st = str(s.get("ccu_st") or "").strip()
        shop = str(s.get("shop_id") or "").strip()
        rows.append({
            "state": "사용 중" if idle <= IDLE_SEC else "쉬는 중",
            "idle_sec": int(idle), "last": _hms(last), "login": _hms(s.get("_login_at")),
            "user_id": s.get("username") or "", "user_nm": s.get("suser_nm") if attend else s.get("ccu_nm") or "",
            "kind": "근태 직원" if attend else _ST.get(st, "마스터" if s.get("auth_type") in ("master", "admin", "date_pw", "bixdev") else st),
            "h_id": s.get("h_id") or "", "s_nm": s.get("s_nm") or s.get("s_id") or "",
            "shop_nm": "" if shop in ("", "ALL") else (s.get("shop_nm") or shop),
            "screen": "근태" if attend else _screen_name(s.get("_page") or ""),
            "device": s.get("_device") or "", "ip": s.get("_ip") or "", "cc_id": s.get("cc_id") or "", "me": s is me,
        })
    rows.sort(key=lambda r: r["idle_sec"])
    return {"rows": rows, "total": len(rows), "using": sum(r["state"] == "사용 중" for r in rows),
            "people": len({r["user_id"].upper() for r in rows}), "idle_min": IDLE_SEC // 60, "timeout_min": timeout // 60}
