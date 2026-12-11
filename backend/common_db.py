"""
common_db.py  –  DB 공통 유틸리티

[변경] cc_id별 연결 풀 분리
  - 기존: 서버 시작 시 CC1 단일 풀만 생성 → CC2/CCG/CCHM 계정도 CC1 DB로 쿼리됨
  - 변경: cc_id별로 독립 풀 관리 → 세션의 cc_id에 맞는 DB로 쿼리

외부 인터페이스:
  - get_db(request)      : FastAPI Depends에서 사용 (Request 추가됨)
  - get_conn(conn_str)   : 직접 연결 생성 (auth_db 등에서 사용, 기존과 동일)
  - get_center_conn_str(): 연결 문자열 반환 (CC1 기본값, 기존과 동일)
  - get_pool_conn(cc_id) : ThreadPool 워커 등에서 풀 연결을 빌릴 때 사용
  - shutdown_pool()      : 서버 종료 시 모든 풀 정리
"""

import os
import re
import queue
import threading
import logging
import pyodbc
from typing import Generator, Optional
from contextlib import contextmanager
from fastapi import Request

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────
# DB 연결 (기존 유지)
# ──────────────────────────────────────────────

def _db_encoding() -> str:
    """
    [CCSFG] DB 문자 인코딩 결정.
    ODBC '{SQL Server}' 드라이버는 Windows 시스템 코드페이지(ANSI)로 한글을 주고받으므로 그 값을 따른다.
      · 한국어 Windows(코드페이지 949) → cp949
      · 'UTF-8 사용' 설정 서버(65001)   → utf-8
    webCC 는 실행 드라이브로 골랐다(H:=cp949, 그 외=utf-8). CCSFG 는 E: 개발 PC(949)에서 utf-8 로 잡혀
    한글 파라미터·리터럴이 깨지거나 쿼리가 실패했다(2026-10-14 확인) → 코드페이지 기준으로 바꿈.
    기존 두 환경(H: 개발 PC=949, D: 운영=UTF-8)도 같은 결과가 나온다.
    .env WEBCC_DB_ENCODING(cp949 / utf-8)으로 강제 지정 가능.
    """
    forced = (os.getenv("WEBCC_DB_ENCODING", "") or "").strip().lower()
    if forced:
        return forced
    import locale
    acp = (locale.getencoding() or "").lower().replace("-", "")
    return "utf-8" if acp in ("utf8", "cp65001") else "cp949"


def get_conn(conn_str: str, timeout: int = 10):
    """
    pyodbc 연결 생성 (공통)
    - 문자열 파라미터를 nvarchar로 전송하여 ntext/varchar 호환 문제 해결
    - auth_db.py / fetch_cc_user_info 등 conn_str을 직접 다루는 곳에서 사용
    """
    # [2026-12-03 잠금 점검] 연결에 프로그램 이름 'CCSFG-WEB' — 막힘이 생기면 SQL Server 에서 웹·POS·PB 중 누구인지 보이게
    #   (sys.dm_exec_sessions.program_name, db_scripts/ccsfg_lock_watch.sql). 연결 문자열에 APP 가 이미 있으면 그대로
    if not re.search(r'(^|;)\s*(APP|Application Name)\s*=', conn_str or '', re.I):
        conn_str = (conn_str or '').rstrip(';') + ';APP=CCSFG-WEB'
    conn = pyodbc.connect(conn_str, timeout=timeout)
    enc = _db_encoding()
    conn.setdecoding(pyodbc.SQL_CHAR, encoding=enc)
    conn.setdecoding(pyodbc.SQL_WCHAR, encoding=enc)
    conn.setencoding(encoding=enc)
    return conn


def get_center_conn_str(cc_id: str = "") -> str:
    """
    센터 DB 연결 문자열 반환
    - cc_id 지정 시 해당 센터 연결 문자열 반환
    - cc_id 미지정 시 WEBCC_CENTER_IDS 첫 번째 ID 기준 (기존 동작 유지)
    """
    if cc_id:
        safe_id = "".join([c if c.isalnum() else "_" for c in cc_id.upper()])
        conn_str = os.getenv(f"WEBCC_CENTER_DB_CONN_STR_{safe_id}", "")
        if conn_str:
            return conn_str

    # fallback: 첫 번째 센터
    center_ids = [
        s.strip().upper()
        for s in os.getenv("WEBCC_CENTER_IDS", "").split(",")
        if s.strip()
    ]
    if center_ids:
        first_id = center_ids[0]
        safe_id = "".join([c if c.isalnum() else "_" for c in first_id])
        return os.getenv(f"WEBCC_CENTER_DB_CONN_STR_{safe_id}", "")
    return ""


# ──────────────────────────────────────────────
# SQL 필터 헬퍼 (매장 멀티선택 · 지사)
# ──────────────────────────────────────────────

def rows_to_dicts(cur, lower: bool = True) -> list:
    """
    [CCSFG] 커서 결과 → dict 리스트 (JSON 응답용 공통 변환)
    - 컬럼명은 소문자 (JSX key 와 맞춤). description 은 fetch 전에 읽는다
    - datetime/date → isoformat(), Decimal → int/float
    webCC 는 화면 db 모듈마다 _rows_to_list 를 복사해 쓰고 있어, CCSFG 신규 화면부터 이 함수를 쓴다.
    사용: business/bsn_svc_crg_term_rtv_db.py, business/bsn_mst_shop_term_anls_db.py, business/bsn_gap_analisys_db.py,
          business/bsn_mst_term_analysis_db.py, business/stt_bsn_mst_shop_day_db.py
    """
    from decimal import Decimal
    if cur.description is None:
        return []
    cols = [(d[0].lower() if lower else d[0]) for d in cur.description]
    out = []
    for r in cur.fetchall():
        row = {}
        for c, v in zip(cols, r):
            if isinstance(v, Decimal):
                v = int(v) if v == int(v) else float(v)
            elif hasattr(v, "isoformat"):
                v = v.isoformat()
            row[c] = v
        out.append(row)
    return out


def check_varchar_bytes(items) -> None:
    """
    [CCSFG] 저장 전 문자 길이 검사 — 센터 DB 문자 컬럼은 varchar(바이트 단위, 한글 2바이트·cp949).
    넘치면 SQL Server 가 '데이터 잘림' 오류로 저장 전체를 실패시키므로 미리 알기 쉬운 안내로 막는다.
    items: [(화면 이름, 값, 컬럼 바이트 수), ...]  — 값이 None/'' 이면 통과
    사용: business/bsn_freeform_db.py(영업일보 저장·도레 정보), business/bsn_svc_crg_term_rtv_db.py(봉사료 지급), suser_work/suser_work_rtv_db.py(근무일지 메모)
    """
    for label, value, max_bytes in items:
        if value is None or value == "":
            continue
        n = len(str(value).encode("cp949", errors="replace"))
        if n > max_bytes:
            last = str(label)[-1:] or " "
            josa = ("은" if (ord(last) - 0xAC00) % 28 else "는") if "가" <= last <= "힣" else "은(는)"
            raise ValueError(f"{label}{josa} 한글 {max_bytes // 2}자(영문·숫자 {max_bytes}자)까지 입력할 수 있습니다.\n"
                             f"지금 {n - max_bytes}바이트(한글 약 {(n - max_bytes + 1) // 2}자) 넘었습니다.")


def build_shop_filter(shop_id_str, col: str = "shop_id"):
    """
    매장 선택값 → (SQL 프래그먼트, 파라미터 리스트) 변환.

    프론트 매장 dddw는 shop_id를 문자열 하나로 전달한다:
      - 'ALL'  또는 빈값  → 전체 (조건 없음)
      - 'S001'            → 단일 매장 (= ? seek 유지)
      - 'S001,S002'       → 멀티 매장 (IN (?,?) — 집합 멤버십)

    반환 프래그먼트는 'AND ...' 접두사를 포함하므로 기존 WHERE 절에 그대로 이어붙인다.
    기존 `shop_id = CASE ISNULL(?,'ALL') WHEN 'ALL' THEN shop_id ELSE ? END`(스칼라 2회
    바인딩)을 대체한다. STRING_SPLIT은 SQL Server 2008 호환/레거시 드라이버 제약으로 쓰지
    않고, 순수 IN 절 + 동적 placeholder로 처리한다 (stock_alert.py 선례).

    사용 예)
        frag, sp = build_shop_filter(shop_id, "a.shop_id")
        sql = f"... WHERE h_id=? AND s_id=? {frag} AND bsn_dt=?"
        params = [h_id, s_id] + sp + [bsn_dt]

    Args:
        shop_id_str: 'ALL' / 'S001' / 'S001,S002' / '' / None
        col:         비교 대상 컬럼(테이블 alias 포함 가능, 예: 'a.shop_id')
    Returns:
        (fragment, params): fragment는 "" | "AND col = ?" | "AND col IN (?,?)" | "AND 1=0"
    """
    if not shop_id_str or shop_id_str == 'ALL':
        return "", []                          # 전체 → 조건 없음
    ids = [s.strip() for s in str(shop_id_str).split(',') if s.strip()]
    if not ids:
        return "AND 1=0", []                   # 빈 집합 → 안전하게 0행
    if len(ids) == 1:
        return f"AND {col} = ?", ids           # 단일은 seek 유지(성능·하위호환)
    ph = ",".join(["?"] * len(ids))
    return f"AND {col} IN ({ph})", ids


def build_shop_seek_filter(conn, h_id: str, s_id: str, shop_id_str, col: str = "shop_id"):
    """
    [CCSFG] 매출 원장(BSN_MST·BSN_GD·BSN_CRG·BSN_DST, STT_BSN_*)용 매장 조건 — DB 부하 줄이기
    원장 PK 가 (H_ID, S_ID, SHOP_ID, BSN_DT, ...) 순서라, 매장이 'ALL'(조건 없음)이면 영업일로 바로 찾지 못하고
    브랜드의 전 매장·전 기간을 훑으며 날짜를 거른다. 'ALL' 이면 그 브랜드의 매장 목록(SHOP PK seek)으로
    IN (...) 을 만들어 매장별 (SHOP_ID, BSN_DT 범위) 탐색이 되게 한다. 결과는 'ALL' 과 같다.
    - 특정 매장/여러 매장: build_shop_filter 와 동일
    - s_id 가 비면(브랜드 전체) 매장 목록을 만들 수 없으므로 build_shop_filter 로 넘긴다
    사용: business/bsn_svc_crg_term_rtv_db.py, bsn_mst_shop_term_anls_db.py, bsn_gap_analisys_db.py, bsn_mst_term_analysis_db.py,
          stt_bsn_mst_shop_day_db.py
    """
    if shop_id_str and shop_id_str != 'ALL':
        return build_shop_filter(shop_id_str, col)
    if not s_id:
        return build_shop_filter(shop_id_str, col)
    ids = shop_ids_for_seek(conn, h_id, s_id, shop_id_str)
    if not ids:
        return "AND 1=0", []
    return f"AND {col} IN ({','.join(['?'] * len(ids))})", ids


# [CCSFG 2026-10-16 공통화] CC 계정(센터 운영 로그인) 종류 — 전에는 라우터 10여 곳에 같은 목록이 따로 있었다.
#   프론트 공통: frontend/src/ccUser.js (같은 목록 유지)
CC_AUTH_TYPES = ("master", "date_pw", "admin", "bixdev")


def is_cc_user(session) -> bool:
    """CC ID(master·date_pw·admin·bixdev)로 로그인한 세션인지"""
    return (session or {}).get("auth_type") in CC_AUTH_TYPES


# [CCSFG 2026-10-21] 주인(master) 계정 아이디 — CC = 기존 DB 서버의 master, CCSFG = 신규 DB 서버용 master (권한 같음).
# 로그인(main._auth_rule_based 마스터 ID)·접속 DB(main._resolve_cc_id_for_rule_account, auth_db._map_special_cc_id)도 이 목록을 쓴다.
# 프론트 목록: frontend/src/ccUser.js CC_OWNER_IDS — 바꾸면 양쪽을 같이 고친다.
CC_OWNER_IDS = ("CC", "CCSFG", "CUBE")
# [CCSFG 2026-11-18 사용자 지시] CUBE 는 규칙 계정이 아니라 일반 CC 사용자(CC_USER)로 로그인하지만 주인 기능(SQL 보기·개발 이력 등)은 CCSFG 와 같게.
#   CC 계정 종류가 아니어도 주인으로 보는 아이디 — 주인 기능만 열고, CC 계정의 전 본사 범위는 주지 않는다(데이터 범위는 그 계정 권한 그대로)
CC_OWNER_USER_IDS = ("CUBE",)


def is_cc_owner(session) -> bool:
    """아이디가 정확히 CC_OWNER_IDS('CC'·'CCSFG'·'CUBE') 인 주인 세션 (대소문자 무시) — CC·CCSFG 는 CC 계정 종류여야 하고,
    CC_OWNER_USER_IDS(CUBE) 는 일반 CC 사용자 로그인도 인정. 사용: dev_history_router.py (개발 이력), sql_view.py (SQL 보기), 고객 통합·고객포인트 검증
    프론트 공통: frontend/src/ccUser.js isCcOwner() — Mdi 의 DDL 관리·QR 발행 버튼·[개발 이력]·[SQL 보기]"""
    uname = str((session or {}).get("username", "")).strip().upper()
    return uname in CC_OWNER_IDS and (is_cc_user(session) or uname in CC_OWNER_USER_IDS)


def is_epse_admin(session) -> bool:
    """[CCSFG 2026-10-22] 입출금 관리자(PB sct.epse_admin_yn = cc_user.epse_admin_yn) — CC 계정은 통과.
    로그인 때 common_shop_db.fetch_cc_user_info 가 세션에 넣는다(그 전에 로그인한 세션은 다시 로그인해야 반영).
    사용: business/shop_bankbook_rtv_router.py (계좌별 잔액 내역) / 프론트 user.epse_admin_yn"""
    if is_cc_user(session):
        return True
    return str((session or {}).get("epse_admin_yn") or "N").strip().upper() == "Y"


def is_dpte_admin(session) -> bool:
    """[CCSFG 2026-11-06] 기안 관리자(PB sct.dpte_admin_yn = cc_user.dpte_admin_yn) — CC 계정은 통과.
    사용: business/department_entry_router.py (기안 확정 탭 · 자금 체크) / 프론트 user.dpte_admin_yn
    (매장 선/미수 저장 shop_money_rtv_router 는 ccu_st A·P 도 허용하는 다른 규칙이라 따로 둔다)"""
    if is_cc_user(session):
        return True
    return str((session or {}).get("dpte_admin_yn") or "N").strip().upper() == "Y"


def supervisor_shop_filter(conn, session: dict, h_id: str, shop_ids: list) -> list:
    """
    [CCSFG] PB f_supervisor_merge 대응 — 슈퍼바이저 계정(ccu_st = 'V')은 담당 매장(SHOP_SV)만 조회한다.
    PB: 리포트 SQL 의 매장 조건 뒤에 'AND 매장컬럼 IN (SELECT SHOP_ID FROM SHOP_SV WHERE H_ID = 본사 AND ccu_id = 로그인 ID)' 를 붙임.
    여기서는 이미 만든 매장 목록(shop_ids_for_seek)을 담당 매장과 교집합으로 줄인다(결과 동일). 그 외 계정은 그대로.
    SHOP_SV PK (CCU_ID, H_ID, S_ID, SHOP_ID) → Seek.
    사용: business/bsn_mst_custom_bill_rtv_db.py (PB 1차 범위에서 f_supervisor_merge 쓰는 화면: 육류빌/식사빌 현황, 일 매출 상세 현황)
    """
    if (session or {}).get("ccu_st") != "V":
        return shop_ids
    cur = conn.cursor()
    cur.execute("SELECT SHOP_ID FROM SHOP_SV WITH(NOLOCK) WHERE CCU_ID = ? AND H_ID = ?", session.get("username", ""), h_id)
    allow = {str(r[0]).strip() for r in cur.fetchall()}
    return [s for s in shop_ids if str(s).strip() in allow]


def shop_ids_for_seek(conn, h_id: str, s_id: str, shop_id_str) -> list:
    """
    [CCSFG] 원장 탐색용 매장 ID 목록 — 'ALL'(또는 빈값)이면 브랜드의 매장 전부(SHOP PK seek), 아니면 고른 매장('A,B' 여러 개 가능).
    build_shop_seek_filter(SQL 조각용)와 PB DataWindow SQL 의 매장 CASE 조건 바꾸기(pbdw_db.retrieve seek_shops)가 같이 쓴다.
    사용: common_db.build_shop_seek_filter, business/customer_style_rtv_db.py
    """
    if shop_id_str and shop_id_str != 'ALL':
        return [x.strip() for x in str(shop_id_str).split(',') if x.strip()]
    cur = conn.cursor()
    cur.execute("SELECT shop_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
    return [r[0] for r in cur.fetchall()]


def build_hq_shop_seek_filter(conn, h_id: str, s_id: str, alias: str = ""):
    """
    [CCSFG 2026-11-17] 본사·브랜드 단위 원장 집계(대시보드 등)용 범위 조건 → (SQL 조각, 인자)
    원장 PK (H_ID, S_ID, SHOP_ID, BSN_DT) 에 매장 조건이 없으면 본사(브랜드)의 전 매장·전 기간을 훑고 날짜를 거른다(HALF-SEEK).
    SHOP 목록(PK seek)으로 브랜드·매장 IN 을 붙여 매장별 영업일 탐색이 되게 한다.
      - 브랜드 있음: "AND {alias}s_id = ? AND {alias}shop_id IN (그 브랜드 매장)"
      - 브랜드 없음: "AND {alias}s_id IN (본사 브랜드) AND {alias}shop_id IN (본사 매장)" — SHOP 에 없는 매장 ID 의 원장 행만 빠짐
      - 매장이 너무 많으면(인자 2,100개 한도) 매장 조건 없이 (예전과 같음)
    사용: dashboard_db.py (본사 대시보드 요약·순위·월별·비교·결제수단·전일 대비)
    """
    a = alias
    cur = conn.cursor()
    if s_id:
        cur.execute("SELECT shop_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
        shops = [r[0] for r in cur.fetchall()]
        if not shops:
            return f"AND {a}s_id = ? AND 1=0", [s_id]
        if len(shops) > 1800:
            return f"AND {a}s_id = ?", [s_id]
        return f"AND {a}s_id = ? AND {a}shop_id IN ({','.join(['?'] * len(shops))})", [s_id] + shops
    cur.execute("SELECT s_id, shop_id FROM shop WITH(NOLOCK) WHERE h_id = ?", h_id)
    pairs = cur.fetchall()
    sids = sorted({r[0] for r in pairs})
    shops = sorted({r[1] for r in pairs})
    if not sids:
        return "AND 1=0", []
    if len(sids) + len(shops) > 1800:
        return "", []
    return (f"AND {a}s_id IN ({','.join(['?'] * len(sids))}) AND {a}shop_id IN ({','.join(['?'] * len(shops))})",
            sids + shops)


def goods_report_shop(conn, h_id: str, s_id: str, shop_id: str) -> str:
    """[CCSFG 2026-10-22 성능] 상품(GOODS)을 찾을 매장 — PB SQL 의 CASE ISNULL(SHOP.goods_report_st,'S') WHEN 'S' THEN 매장 ELSE 'ALL' END 와 같은 값.
    매장 'ALL' 이면 'ALL'. 한 매장이면 그 매장의 goods_report_st 를 한 번 읽어 정한다(SHOP PK Seek).
    사용: bsnManagement/bsn_mst_hq_rtv_db.py(_goods_shop) · menu_matrix_db.py (2026-12-07 공통으로 옮김)"""
    if not shop_id or shop_id == 'ALL':
        return 'ALL'
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(goods_report_st, 'S') FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?",
                h_id, s_id, shop_id)
    r = cur.fetchone()
    return shop_id if (r is None or str(r[0]).strip() == 'S') else 'ALL'


def check_session_scope(session: dict, h_id: str, s_id: str, shop_id: str):
    """
    [CCSFG 2026-10-21] 조회·저장 대상(h_id/s_id/shop_id)이 로그인 사용자 범위인지 검증 — 벗어나면 403.
    CC 계정 종류(CC_AUTH_TYPES)는 전 범위. 본사 다르면 403, 브랜드·매장 사용자(ccu_st B/R/S/U)는 자기 브랜드만,
    매장 사용자(S/U)는 자기 매장만 (shop_id='ALL' 도 자기 매장이 아니므로 403).
    합친 복사본: expense/expense_auth.check_scope · kiosk_ctrl_router._check_scope (같은 규칙이던 것)
    사용: 경상비·입출금 화면, 키오스크 원격 제어, 근무일지(suser_work/suser_work_rtv_router.py)
    """
    from fastapi import HTTPException   # common_db 는 DB 모듈이라 여기서만
    if (session or {}).get("auth_type", "") in CC_AUTH_TYPES:
        return
    ccu_st = session.get("ccu_st", "")
    u_hid = (session.get("h_id") or "").strip()
    u_sid = (session.get("s_id") or "").strip()
    u_shop = (session.get("shop_id") or "").strip()
    if u_hid and u_hid != h_id:
        raise HTTPException(status_code=403, detail="본사 권한이 없습니다.")
    if ccu_st in ("B", "R", "S", "U") and u_sid and u_sid != s_id:
        raise HTTPException(status_code=403, detail="브랜드 권한이 없습니다.")
    if ccu_st in ("S", "U") and u_shop and u_shop != shop_id:
        raise HTTPException(status_code=403, detail="매장 권한이 없습니다.")


def require_session_scope(request, h_id: str, s_id: str, shop_id: str) -> dict:
    """
    [CCSFG 2026-12-11 오픈 전 점검] 라우터용: 로그인 확인(401) + check_session_scope(매장 계정은 자기 매장만 — 'ALL'·빈 값도 403). 세션을 돌려준다.
    매장 계정이 shop_id=ALL 로 같은 브랜드 다른 매장 매출을 받던 조회 API 에 쓴다 (상품 분석·기간 대비·월별·매장별 분석 등).
    """
    from fastapi import HTTPException
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session


def scope_violation(session: dict, params) -> str:
    """
    [CCSFG 2026-12-11 오픈 전 점검] 모든 API 앞(main.py 미들웨어)에서 주소의 h_id·s_id·shop_id 가 로그인 범위인지 본다 — 벗어나면 이유, 아니면 ''.
    매장 계정이 주소의 매장만 바꿔 다른 매장 매출을 받을 수 있던 API 가 있어(상품 분석 일부 탭·기간 대비·월별 분석 등) 한 곳에서 막는다.
    check_session_scope 와 같은 규칙이되 'ALL' 은 통과 — 상품·코드처럼 브랜드 공통 자료(shop_id='ALL')를 찾는 조회가 있어서.
    매장 계정의 'ALL'(브랜드 전체)을 막아야 하는 화면은 라우터에서 check_session_scope 를 부른다.
    CC 계정 종류는 검사하지 않는다. 끄기: .env WEBCC_SCOPE_GUARD=N
    """
    if not session or session.get("auth_type", "") in CC_AUTH_TYPES:
        return ""
    get = lambda k: (params.get(k) or "").strip()   # noqa: E731
    ccu_st = session.get("ccu_st", "")
    u_hid = (session.get("h_id") or "").strip()
    u_sid = (session.get("s_id") or "").strip()
    u_shop = (session.get("shop_id") or "").strip()
    h, s, shop = get("h_id"), get("s_id"), get("shop_id")
    if h and u_hid and h != u_hid:
        return "본사 권한이 없습니다."
    if ccu_st in ("B", "R", "S", "U") and s and s != "ALL" and u_sid and s != u_sid:
        return "브랜드 권한이 없습니다."
    if ccu_st in ("S", "U") and shop and shop != "ALL" and u_shop and shop != u_shop:
        return "매장 권한이 없습니다."
    return ""


def pb_shop_st(conn, session: dict, h_id: str, s_id: str, shop_id: str) -> str:
    """
    [CCSFG 2026-11-27] PB dw_shop.shop_st (uo_ss_shop_dddw_rtv) — 상품(goods)을 찾을 매장. 매장 ID 가 아니다.
    PB: CC·본사·브랜드·지사·대리점·SV 계정(ccu_st A/H/B/R/P/V)은 항상 'ALL'.
        매장 계정(S/U)만 f_get_shop_id = SHOP.SHOP_ST 가 'Y'·'U' 면 그 매장, 아니면 'ALL'.
    PB 양식 SQL 의 goods.shop_id = :shop_st 에 쓴다 (취소 분석 상품취소·상세 등).
    """
    if (session or {}).get("auth_type", "") in CC_AUTH_TYPES or session.get("ccu_st", "") not in ("S", "U"):
        return "ALL"
    if not shop_id or shop_id == "ALL":
        return "ALL"
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(shop_st, 'N') FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?",
                h_id, s_id, shop_id)
    r = cur.fetchone()
    return shop_id if r and (r[0] or "").strip() in ("Y", "U") else "ALL"


# PB 식 매장 조건 — X.shop_id = CASE … ? … 'ALL' … THEN X.shop_id ELSE ? END (? 두 개 = 매장 값)
_SHOP_CASE_Q = re.compile(
    r"(?P<col>[\w.]*shop_id)\s*=\s*CASE\s+(?:"
    r"WHEN\s+\?\s*=\s*'ALL'"                                   # CASE WHEN ? = 'ALL'
    r"|\?\s+WHEN\s+'ALL'"                                       # CASE ? WHEN 'ALL'
    r"|ISNULL\(\s*\?\s*,\s*'ALL'\s*\)\s+WHEN\s+'ALL'"            # CASE ISNULL(?, 'ALL') WHEN 'ALL'
    r"|WHEN\s+ISNULL\(\s*\?\s*,\s*'ALL'\s*\)\s*=\s*'ALL'"        # CASE WHEN ISNULL(?, 'ALL') = 'ALL'
    r")\s+THEN\s+(?P<col2>[\w.]*shop_id)\s+ELSE\s+\?\s+END",
    re.I)


# 매장 목록 IN 으로 바꿔도 결과가 같은 테이블 — 행의 shop_id 가 늘 실제 매장인 원장류 + SHOP 자신.
# 기초 정보 표(상품권·시간대·분류 등)는 브랜드 공통 행을 shop_id = 'ALL' 로 두므로 넣지 않는다(바꾸면 그 행이 빠짐).
_SEEK_TABLES = re.compile(r"^(BSN_\w+|STT_\w+|CUSTOMER_ENTRY|SHOP|SO_GOODS|SORDER|SO_\w+|SUSER_WORK|SUSER_SALARY|EXPENSE_ENTRY|PREPAID_\w*ENTRY\w*|PPC_\w*ENTRY\w*)$", re.I)
_FROM_ALIAS = re.compile(r"(?:\bFROM|\bJOIN)\s+(?:dbo\.)?(\w+)(?:\s+(?:AS\s+)?(?!WITH\b|ON\b|WHERE\b|JOIN\b|LEFT\b|INNER\b|RIGHT\b|CROSS\b|GROUP\b|ORDER\b)(\w+))?", re.I)
_COMMA_ALIAS = re.compile(r",\s*(?:dbo\.)?(\w+)(?:\s+(?:AS\s+)?(?!WITH\b)(\w+))?\s*WITH\s*\(\s*NOLOCK", re.I)   # PB 식 쉼표 조인 — WITH(NOLOCK) 이 붙은 것만 테이블로


def _alias_tables(sql: str) -> dict:
    """SQL 의 FROM/JOIN 테이블 별칭 → 테이블 이름 (대문자). 별칭 없이 쓰면 테이블 이름 자신."""
    out = {}
    flat = " ".join(sql.split())
    for m in list(_FROM_ALIAS.finditer(flat)) + list(_COMMA_ALIAS.finditer(flat)):
        t, a = m.group(1).upper(), (m.group(2) or "").upper()
        if t in ("SELECT", "WITH", "NOLOCK") or t.isdigit():
            continue
        out.setdefault(t, t)
        if a:
            out[a] = t
    return out


def exec_long_sp(conn, sql: str, *params, timeout: int = 600) -> None:
    """[CCSFG 2026-10-27] 오래 걸리는 저장 프로시저 실행(EXEC) — 이 호출만 제한 시간을 늘리고(PB 안내 '최장 10분'), 결과 집합을 끝까지 넘긴 뒤 커밋.
    실패하면 롤백. 제한 시간은 끝나면 원래대로. PB 는 소스에 적힌 관리자 계정으로 따로 접속했지만 웹은 평소 연결(백엔드 계정)로 실행한다.
    사용: suser_work/sua_cret_db.py(일용직 근태 자료 수신), suser_work/suw_cret_db.py(근태 자료 수신·ERP 전송)"""
    old = conn.timeout
    conn.timeout = timeout
    try:
        cur = conn.cursor()
        cur.execute(sql, *params)
        while cur.nextset():
            pass
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.timeout = old


def ym_bounds(ym: str):
    """[CCSFG 2026-10-26] 'YYYYMM'(또는 'YYYY-MM') → (그 달 1일, 다음 달 1일) — `col >= ? AND col < ?` 로 쓴다.
    `CONVERT(VARCHAR(6), bsn_dt, 112) = ?` 처럼 날짜 칸에 함수를 씌우면 원장 (매장, 일자) 탐색이 안 된다.
    사용: analysis/shop_positioning_db.py, analysis/shop_pnl_sim_db.py"""
    from datetime import date
    s = str(ym).replace("-", "")
    y, m = int(s[:4]), int(s[4:6])
    return date(y, m, 1), (date(y + 1, 1, 1) if m == 12 else date(y, m + 1, 1))


def apply_shop_seek_sql(conn, h_id: str, s_id: str, shop_id_str, sql: str, params):
    """
    [CCSFG 2026-10-21 조회 성능 전수 조사] SQL 에 박힌 PB 식 매장 CASE 조건을 매장 목록으로 바꾼다 → (sql, params)
      - 매장 'ALL'(빈값) + 브랜드 있음 → X.shop_id IN (브랜드 매장 목록)   (원장 (SHOP_ID, BSN_DT) Seek, 결과 'ALL' 과 같음)
      - 특정 매장 'S001' / 여러 매장 'S001,S002' → X.shop_id = ? / IN (?, ?)
      - 브랜드가 비면 그대로 둔다(매장 목록을 만들 수 없음)
    값을 인자로 바인딩하면 SQL Server 는 어떤 값이 와도 맞는 계획을 세워야 해서 CASE 식으로는 매장·날짜로 바로 찾지 못한다
    (docs/perf-audit.md — 값 직접 넣은 plancheck 에서는 Seek 로 보여 놓쳤다).
    안전장치: 바꿀 ? 두 자리의 값이 shop_id_str 와 같을 때만 바꾼다(아니면 그 자리는 그대로).
    사용: 매출 원장 조회 db 모듈들 — 실행 직전 `sql, params = apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params)`
    """
    params = list(params)
    shop = (shop_id_str or "").strip()
    if shop and shop != "ALL":
        ids = [x.strip() for x in shop.split(",") if x.strip()]
    elif s_id:
        ids = None   # 필요할 때 한 번만 조회
    else:
        return sql, params
    out, new_params, pos, last = [], [], 0, 0
    aliases = None
    for m in _SHOP_CASE_Q.finditer(sql):
        if m.group("col").lower() != m.group("col2").lower():
            continue
        # 매장 'ALL' → 매장 목록 IN 은 원장류·SHOP 일 때만 (기초 정보 표의 shop_id='ALL' 공통 행이 빠지지 않게).
        # 매장을 골랐으면(ALL 아님) CASE 는 어느 표든 'X.shop_id = 그 매장' 과 같은 뜻이라 표를 가리지 않는다 (2026-10-22)
        if not shop or shop == "ALL":
            if aliases is None:
                aliases = _alias_tables(sql)
            q = m.group("col").rsplit(".", 1)[0].upper() if "." in m.group("col") else ""
            tbl = aliases.get(q) if q else (next(iter(set(aliases.values()))) if len(set(aliases.values())) == 1 else None)
            if not tbl or not _SEEK_TABLES.match(tbl):
                continue
        before = sql[last:m.start()]
        n_before = pos + before.count("?")
        if n_before + 1 >= len(params) or str(params[n_before]).strip() != shop and not (not shop and params[n_before] in (None, "", "ALL")):
            continue                                            # 값이 매장이 아니면 건드리지 않음
        if ids is None:
            ids = shop_ids_for_seek(conn, h_id, s_id, "ALL")
        out.append(before)
        new_params += params[pos:n_before]
        if not ids:
            out.append("1=0")
        else:
            out.append(f"{m.group('col')} IN ({','.join(['?'] * len(ids))})" if len(ids) > 1 else f"{m.group('col')} = ?")
            new_params += ids
        pos = n_before + 2
        last = m.end()
    if last == 0:
        return sql, params
    out.append(sql[last:])
    new_params += params[pos:]
    return "".join(out), new_params


def shop_ids_or_none(conn, h_id: str, s_id: str, shop_id_str):
    """[CCSFG] pbdw_db.retrieve(seek_shops=) 용 — 매장 목록 IN 으로 바꿀 수 있으면 목록, 브랜드가 비어 'ALL' 이면 None(바꾸지 않음)"""
    if (shop_id_str and shop_id_str != "ALL") or s_id:
        return shop_ids_for_seek(conn, h_id, s_id, shop_id_str)
    return None


def brand_ids_for_seek(conn, h_id: str, s_id: str) -> list:
    """
    [CCSFG] 브랜드를 골랐으면 [s_id], 비었으면 본사의 브랜드 전부 — 원장(BSN_*) 조회를 브랜드별로 나눠 (H, S, SHOP, BSN_DT) 탐색하게 (CLAUDE.md §22).
    사용: business/bsn_gap_analisys_db.py, business/customer_shop_pnt_rtv_db.py
    """
    if s_id:
        return [s_id]
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT s_id FROM shop WITH(NOLOCK) WHERE h_id = ? ORDER BY s_id", h_id)
    return [r[0] for r in cur.fetchall()]


def build_bid_filter(b_id, col: str = "shop.b_id", via_shop_of: str = ""):
    """
    지사 선택값 → (SQL 프래그먼트, 파라미터 리스트) 변환. build_shop_filter 와 같은 사용법.

      - '' / None / 'ALL' → 조건 없음 (b_id 가 NULL 인 매장·행도 그대로 나온다)
      - 'B01'             → 그 지사 매장만

    지사는 매장(SHOP.b_id) 기준으로 거른다 (마감 매출 조회 stt_bsn_mst_db 와 같은 기준).
      - SHOP 을 직접 읽거나 이미 조인한 쿼리: col 에 SHOP 의 b_id 컬럼  → "AND col = ?"
      - 매출 테이블만 읽는 쿼리: via_shop_of 에 그 테이블 별칭(또는 이름)
        → "AND EXISTS (SELECT 1 FROM SHOP ... 같은 매장의 b_id = ?)"
        매출 테이블(stt_bsn_mst 등)의 b_id 는 NULL 인 행이 섞여 있어 직접 비교하지 않는다.

    금지: `b_id = CASE ISNULL(?, '') WHEN '' THEN b_id ELSE ? END`
      지사를 안 골라도 b_id = b_id 가 되어 b_id 가 NULL 인 매장·행이 통째로 빠진다
      (2026-10-12 요일 분석이 목·일만 나온 원인).

    사용 화면: 요일·공휴일 매출 분석, 점포 벤치마크, SSSG 동일점포 성장률,
              취소/반품 등록, 시간대 소분류 등록, 매장마스터 수신관리, 영수증 금액 이벤트(매장)

    사용 예)
        bid_frag, bid_p = build_bid_filter(b_id, via_shop_of="m")      # FROM stt_bsn_mst m
        bid_frag, bid_p = build_bid_filter(b_id, "shop.b_id")          # FROM shop
        sql = f"... WHERE m.h_id = ? AND m.s_id = ? {bid_frag} AND ..."
        params = [h_id, s_id] + bid_p + [...]
    """
    b = (b_id or '').strip()
    if not b or b == 'ALL':
        return "", []
    if via_shop_of:
        t = via_shop_of
        return (
            "AND EXISTS (SELECT 1 FROM SHOP bsh WITH(NOLOCK)"
            f" WHERE bsh.h_id = {t}.h_id AND bsh.s_id = {t}.s_id"
            f" AND bsh.shop_id = {t}.shop_id AND bsh.b_id = ?)"
        ), [b]
    return f"AND {col} = ?", [b]


# ──────────────────────────────────────────────
# 연결 풀 (Queue 기반)
# ──────────────────────────────────────────────

class ConnectionPool:
    """
    간단한 pyodbc 연결 풀
    - max_size개까지 연결을 미리/필요시 생성하여 재사용
    - 사용 후 반납하면 다음 요청이 재사용
    - 연결이 끊어진 경우 자동으로 새 연결 생성
    """

    def __init__(self, conn_str: str, cc_id: str = "", max_size: int = 5, timeout: int = 10):
        self._conn_str = conn_str
        self._cc_id = cc_id
        self._max_size = max_size
        self._timeout = timeout
        self._pool = queue.Queue(maxsize=max_size)
        self._size = 0
        self._lock = threading.Lock()
        self._spids = {}   # id(conn) -> SQL Server 세션 번호 (db_watch 가 막힘 기록에 웹 사용자를 적을 때)

    def spid(self, conn):
        return self._spids.get(id(conn))

    def _create_conn(self) -> pyodbc.Connection:
        conn = get_conn(self._conn_str, self._timeout)
        # [CCSFG 2026-11-16 잠금 점검] 웹 연결의 잠금 대기 상한·교착 우선순위 (세션 설정 — 연결이 살아 있는 동안 유지)
        #  - LOCK_TIMEOUT: 다른 곳(POS·PB)이 잡은 잠금을 기다리는 최대 시간. 없으면 쿼리 제한(120초)까지 기다리며
        #    그동안 이미 잡은 잠금을 쥔 채 뒤 요청을 줄 세운다 → 넘으면 1222 오류(화면: '다른 곳에서 처리하고 있습니다')
        #  - DEADLOCK_PRIORITY LOW: 교착이 나면 웹 쪽이 물러난다(매장 POS·기존 프로그램 작업 보호)
        try:
            cur = conn.cursor()
            cur.execute(f"SET LOCK_TIMEOUT {_lock_timeout_ms()}")
            cur.execute("SET DEADLOCK_PRIORITY LOW")
            cur.close()
        except Exception as e:   # 설정 실패가 연결을 막지 않게
            logger.warning(f"[db] 잠금 설정 실패 (계속 진행): {e}")
        try:   # 세션 번호 (db_watch 막힘 기록용) - 못 읽어도 그냥 넘어간다
            row = conn.cursor().execute("SELECT @@SPID").fetchone()
            if row:
                self._spids[id(conn)] = row[0]
        except Exception:
            pass
        return conn

    def _is_alive(self, conn: pyodbc.Connection) -> bool:
        try:
            conn.execute("SELECT 1")
            return True
        except Exception:
            return False

    def acquire(self) -> pyodbc.Connection:
        try:
            conn = self._pool.get_nowait()
            if self._is_alive(conn):
                return conn
            try:
                conn.close()
            except Exception:
                pass
            with self._lock:
                self._size -= 1
        except queue.Empty:
            pass

        with self._lock:
            if self._size < self._max_size:
                self._size += 1
                try:
                    return self._create_conn()
                except Exception:
                    self._size -= 1
                    raise

        try:
            conn = self._pool.get(timeout=30)
            if self._is_alive(conn):
                return conn
            try:
                conn.close()
            except Exception:
                pass
            with self._lock:
                self._size -= 1
            return self._create_conn()
        except queue.Empty:
            raise RuntimeError("DB 연결 풀 타임아웃 – 연결을 확보할 수 없습니다.")

    def release(self, conn: pyodbc.Connection):
        try:
            conn.rollback()
        except Exception:
            pass
        try:
            self._pool.put_nowait(conn)
        except queue.Full:
            try:
                conn.close()
            except Exception:
                pass
            with self._lock:
                self._size -= 1

    def close_all(self):
        while not self._pool.empty():
            try:
                conn = self._pool.get_nowait()
                conn.close()
            except Exception:
                pass
        with self._lock:
            self._size = 0

    @property
    def status(self) -> dict:
        return {
            "cc_id": self._cc_id,
            "max_size": self._max_size,
            "created": self._size,
            "available": self._pool.qsize(),
            "in_use": self._size - self._pool.qsize(),
        }


# ──────────────────────────────────────────────
# ★ cc_id별 풀 딕셔너리 (핵심 변경)
# ──────────────────────────────────────────────

_pools: dict[str, ConnectionPool] = {}   # { cc_id: ConnectionPool }
_pools_lock = threading.Lock()

POOL_MAX_SIZE = int(os.getenv("WEBCC_DB_POOL_SIZE", "8"))
QUERY_TIMEOUT = int(os.getenv("WEBCC_DB_QUERY_TIMEOUT", "120"))  # 쿼리 실행 최대 초 (기본 2분)


def _lock_timeout_ms() -> int:
    """[CCSFG 2026-11-16] 잠금 대기 상한(밀리초) — .env WEBCC_DB_LOCK_TIMEOUT_MS (기본 10000 = 10초, -1 = 무제한). 새 연결을 만들 때 읽는다"""
    try:
        return int(os.getenv("WEBCC_DB_LOCK_TIMEOUT_MS", "10000"))
    except ValueError:
        return 10000


def _get_pool(cc_id: str = "") -> ConnectionPool:
    """
    cc_id에 해당하는 연결 풀 반환 (없으면 lazy 생성)
    cc_id가 비어있으면 첫 번째 센터 풀 사용
    """
    # 정규화: 빈값이면 첫 번째 센터 ID로
    if not cc_id:
        center_ids = [
            s.strip().upper()
            for s in os.getenv("WEBCC_CENTER_IDS", "").split(",")
            if s.strip()
        ]
        cc_id = center_ids[0] if center_ids else "DEFAULT"

    cc_id = cc_id.upper()

    if cc_id in _pools:
        return _pools[cc_id]

    with _pools_lock:
        if cc_id in _pools:
            return _pools[cc_id]

        conn_str = get_center_conn_str(cc_id)
        if not conn_str:
            raise RuntimeError(
                f"cc_id='{cc_id}'에 해당하는 DB 연결 문자열이 없습니다. "
                f".env의 WEBCC_CENTER_DB_CONN_STR_{cc_id} 를 확인하세요."
            )

        pool = ConnectionPool(conn_str, cc_id=cc_id, max_size=POOL_MAX_SIZE)
        _pools[cc_id] = pool
        logger.info(f"DB 연결 풀 생성: cc_id={cc_id}, max_size={POOL_MAX_SIZE}")
        return pool


def _extract_cc_id_from_request(request: Request) -> str:
    """Request 세션에서 cc_id 추출"""
    try:
        from main import _get_current_session
        session = _get_current_session(request)
        if session:
            return session.get("cc_id", "")
    except Exception:
        pass
    return ""


def shutdown_pool():
    """
    서버 종료 시 호출 – main.py의 shutdown 이벤트에 등록
    예) @app.on_event("shutdown")
        def on_shutdown(): shutdown_pool()
    """
    global _pools
    with _pools_lock:
        for cc_id, pool in _pools.items():
            pool.close_all()
            logger.info(f"DB 연결 풀 종료: cc_id={cc_id}")
        _pools = {}


# ──────────────────────────────────────────────
# FastAPI Depends 제너레이터
# ──────────────────────────────────────────────

def get_db(request: Request) -> Generator:
    """
    FastAPI의 Depends에서 호출.
    세션의 cc_id에 맞는 풀에서 연결을 빌려주고, 응답 종료 시 반납.

    ★ 라우터 코드 변경 불필요 – FastAPI가 Request를 자동 주입
    예) conn: pyodbc.Connection = Depends(get_db)
    """
    cc_id = _extract_cc_id_from_request(request)
    pool = _get_pool(cc_id)
    conn = pool.acquire()
    # [CCSFG] CC 계정의 조회(GET) 요청만 실행 SQL 을 기록 → 화면 오른쪽 버튼 [SQL 보기] (sql_view.py). 그 외 요청은 None
    from sql_view import start_recording
    rec = start_recording(request)
    import db_watch   # [CCSFG 2026-12-10] 이 세션을 지금 누가 쓰는지 (막힘·오래 걸린 실행 기록용, 메모리에만)
    who = db_watch.note(pool._conn_str, pool.spid(conn), request)
    try:
        conn.timeout = QUERY_TIMEOUT  # 쿼리 실행 타임아웃 (초과 시 자동 취소)
        yield conn if rec is None else rec.wrap(conn)
    finally:
        db_watch.forget(who)
        if rec is not None:
            rec.finish()
        try:
            conn.timeout = 0  # 반납 전 타임아웃 리셋 (0=무제한, 풀 헬스체크용)
        except Exception:
            pass
        pool.release(conn)


# ──────────────────────────────────────────────
# ThreadPool 워커용 컨텍스트 매니저
# ──────────────────────────────────────────────

@contextmanager
def get_pool_conn(cc_id: str = ""):
    """
    ThreadPoolExecutor 내부에서 풀 연결을 빌릴 때 사용
    with get_pool_conn(cc_id) as conn:
        result = some_db_func(conn, ...)
    """
    pool = _get_pool(cc_id)
    conn = pool.acquire()
    try:
        conn.timeout = QUERY_TIMEOUT
        yield conn
    finally:
        try:
            conn.timeout = 0
        except Exception:
            pass
        pool.release(conn)


# ──────────────────────────────────────────────
# SYS_USER_GRID: 사용자별 그리드 레이아웃
# ──────────────────────────────────────────────

def fetch_grid_config(conn: pyodbc.Connection, ccu_id: str, menu_id: str, grid_id: str) -> str:
    """그리드 설정 JSON 조회 (없으면 빈 문자열)"""
    cur = conn.cursor()
    cur.execute(
        "SELECT GRID_CONFIG FROM SYS_USER_GRID WITH(NOLOCK) "
        "WHERE CCU_ID = ? AND MENU_ID = ? AND GRID_ID = ?",
        ccu_id, menu_id, grid_id,
    )
    row = cur.fetchone()
    return row[0] if row else ""


def save_grid_config(conn: pyodbc.Connection, ccu_id: str, menu_id: str, grid_id: str, config_json: str):
    """그리드 설정 저장 (UPSERT)"""
    cur = conn.cursor()
    cur.execute(
        "SELECT 1 FROM SYS_USER_GRID WITH(NOLOCK) "
        "WHERE CCU_ID = ? AND MENU_ID = ? AND GRID_ID = ?",
        ccu_id, menu_id, grid_id,
    )
    if cur.fetchone():
        cur.execute(
            "UPDATE SYS_USER_GRID SET GRID_CONFIG = ?, MOD_DT = GETDATE() "
            "WHERE CCU_ID = ? AND MENU_ID = ? AND GRID_ID = ?",
            config_json, ccu_id, menu_id, grid_id,
        )
    else:
        cur.execute(
            "INSERT INTO SYS_USER_GRID (CCU_ID, MENU_ID, GRID_ID, GRID_CONFIG) "
            "VALUES (?, ?, ?, ?)",
            ccu_id, menu_id, grid_id, config_json,
        )
    conn.commit()


def delete_grid_config(conn: pyodbc.Connection, ccu_id: str, menu_id: str, grid_id: str):
    """그리드 설정 삭제 (초기화)"""
    cur = conn.cursor()
    cur.execute(
        "DELETE FROM SYS_USER_GRID WHERE CCU_ID = ? AND MENU_ID = ? AND GRID_ID = ?",
        ccu_id, menu_id, grid_id,
    )
    conn.commit()
