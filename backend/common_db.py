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

def get_conn(conn_str: str, timeout: int = 10):
    """
    pyodbc 연결 생성 (공통)
    - 문자열 파라미터를 nvarchar로 전송하여 ntext/varchar 호환 문제 해결
    - auth_db.py / fetch_cc_user_info 등 conn_str을 직접 다루는 곳에서 사용
    """
    conn = pyodbc.connect(conn_str, timeout=timeout)
    # 인코딩 자동 감지: 로컬(H:\)=cp949, 운영(D:\)=utf-8
    # .env의 영향 제거 — 경로 기반으로 안전하게 분기
    _script_drive = os.path.abspath(__file__).replace('\\', '/')[:2].lower()
    enc = 'cp949' if _script_drive == 'h:' else 'utf-8'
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
              취소/반품 등록, 시간대 소분류 등록, 매장마스터 수신관리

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

    def _create_conn(self) -> pyodbc.Connection:
        return get_conn(self._conn_str, self._timeout)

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
    try:
        conn.timeout = QUERY_TIMEOUT  # 쿼리 실행 타임아웃 (초과 시 자동 취소)
        yield conn
    finally:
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
