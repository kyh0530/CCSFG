"""
shop_token_auth.py — 매장(키오스크/태블릿 등) 직접 호출용 토큰 인증

목적:
  CubeStation·CubeKiosk가 webCC API를 호출할 때 세션 로그인 없이
  매장 단위 토큰으로 인증한다. 매장 토큰은 SHOP 테이블의 SHOP_API_TOKEN
  컬럼에 보관 (db_scripts/shop_api_token_alter.sql 참조).

  헤더:
    X-Shop-Token : 매장 토큰 (랜덤 hex/UUID 등 64자 이내)
    X-CC-Id      : 센터 ID (예: CC1, CC-AK)
    X-H-Id       : 본사 ID
    X-S-Id       : 브랜드 ID
    X-Shop-Id    : 매장 ID

  검증 방식:
    SELECT 1 FROM SHOP WHERE H_ID=? AND S_ID=? AND SHOP_ID=? AND SHOP_API_TOKEN=?
    매 요청마다 SQL 호출은 부담이므로 60초 인메모리 캐시 (token → ctx).
    캐시는 토큰 회수 시 운영자가 webCC 재시작 또는 60초 대기로 무효화.

  토큰 발급:
    매장 PC(CubeStation) 가 첫 실행 시 webCC SQL Server 에 직접 접속하여
    SHOP_API_TOKEN 이 NULL 인 매장에 NEWID() 로 채움 (shop_token_bootstrap.py).
    webCC HTTP 측은 발급 API 를 노출하지 않는다 (deterministic 위조 방지).

비고:
  - 마스터 수신(master_sync.py) 은 SHOP 테이블을 동기화 대상에 포함하지
    않으므로 SHOP_API_TOKEN 이 매장 로컬 MariaDB 로 유출되지 않는다.
  - 회수: UPDATE SHOP SET SHOP_API_TOKEN=NULL → 매장 PC 다음 시작 시 재발급.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Generator

import pyodbc
from fastapi import Depends, Header, HTTPException

logger = logging.getLogger(__name__)


# ── 캐시 (cc_id, token) → ctx ──────────────────────────────
# 60초 TTL. 매장 토큰 회수 시 최대 60초 후에 적용됨.
_CACHE_TTL_SEC = 60
_cache: dict[tuple[str, str], tuple[float, dict]] = {}
_cache_lock = threading.Lock()


def _cache_get(cc_id: str, token: str) -> dict | None:
    key = (cc_id, token)
    with _cache_lock:
        v = _cache.get(key)
        if not v:
            return None
        ts, ctx = v
        if (time.time() - ts) > _CACHE_TTL_SEC:
            _cache.pop(key, None)
            return None
        return ctx


def _cache_put(cc_id: str, token: str, ctx: dict) -> None:
    key = (cc_id, token)
    with _cache_lock:
        _cache[key] = (time.time(), ctx)
        # 캐시 크기 제한 — 폭주 시 메모리 보호. 단순 LRU 대신 임계 도달 시 절반 제거.
        if len(_cache) > 5000:
            for k in list(_cache.keys())[: len(_cache) // 2]:
                _cache.pop(k, None)


def _cache_invalidate(cc_id: str, token: str) -> None:
    with _cache_lock:
        _cache.pop((cc_id, token), None)


# ── DB 조회: SHOP.SHOP_API_TOKEN 검증 ──────────────────────
def _verify_in_db(cc_id: str, h_id: str, s_id: str, shop_id: str, token: str) -> bool:
    """SHOP 테이블에서 토큰 일치 여부 확인.

    PK(H_ID, S_ID, SHOP_ID) 시킹 후 컬럼 비교 — 풀스캔 발생 없음.
    예외 발생 시 False 반환 (인증 실패로 처리, 자세한 로그는 logger).
    """
    from common_db import _get_pool, QUERY_TIMEOUT  # 순환참조 회피

    try:
        pool = _get_pool(cc_id)
    except Exception as e:
        logger.error("shop token: cc_id 풀 조회 실패 cc=%s err=%s", cc_id, e)
        return False

    conn: pyodbc.Connection | None = None
    try:
        conn = pool.acquire()
        try:
            conn.timeout = QUERY_TIMEOUT
        except Exception:
            pass
        cur = conn.cursor()
        cur.execute(
            """
            SELECT TOP 1 1
              FROM SHOP WITH(NOLOCK)
             WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
               AND SHOP_API_TOKEN IS NOT NULL
               AND SHOP_API_TOKEN <> ''
               AND SHOP_API_TOKEN = ?
            """,
            (h_id, s_id, shop_id, token),
        )
        row = cur.fetchone()
        return row is not None
    except Exception as e:
        logger.error(
            "shop token DB 검증 실패: cc=%s h=%s s=%s shop=%s err=%s",
            cc_id, h_id, s_id, shop_id, e,
        )
        return False
    finally:
        if conn is not None:
            try:
                conn.timeout = 0
            except Exception:
                pass
            try:
                pool.release(conn)
            except Exception:
                pass


# ── FastAPI 의존성: 토큰 검증 ──────────────────────────────
def verify_shop_token(
    x_shop_token: str = Header(..., alias="X-Shop-Token", description="매장 토큰"),
    x_cc_id:      str = Header(..., alias="X-CC-Id",      description="센터 ID"),
    x_h_id:       str = Header(..., alias="X-H-Id",       description="본사 ID"),
    x_s_id:       str = Header(..., alias="X-S-Id",       description="브랜드 ID"),
    x_shop_id:    str = Header(..., alias="X-Shop-Id",    description="매장 ID"),
) -> dict:
    """헤더에서 매장 토큰을 추출해 검증하고 매장 컨텍스트 dict를 반환.

    실패 시 401. 성공 시 라우터에서 ctx['h_id'], ctx['cc_id'] 등으로 사용.
    """
    cc_id   = (x_cc_id   or "").strip().upper()
    h_id    = (x_h_id    or "").strip()
    s_id    = (x_s_id    or "").strip()
    shop_id = (x_shop_id or "").strip()
    token   = (x_shop_token or "").strip()

    if not (cc_id and h_id and s_id and shop_id and token):
        raise HTTPException(status_code=400, detail="매장 토큰 헤더 누락")

    # 캐시 hit
    cached = _cache_get(cc_id, token)
    if cached:
        # 캐시된 컨텍스트의 매장 식별자가 헤더와 일치해야 안전
        # (다른 매장이 같은 토큰을 들고 시도하는 시나리오 방어)
        if (cached.get("h_id") == h_id
            and cached.get("s_id") == s_id
            and cached.get("shop_id") == shop_id):
            return cached
        # 불일치 — 캐시 무효화 후 DB 재검증
        _cache_invalidate(cc_id, token)

    # DB 검증
    if not _verify_in_db(cc_id, h_id, s_id, shop_id, token):
        # 토큰/매장 불일치 — 토큰 자체는 절대 로그에 남기지 않는다.
        logger.warning(
            "shop token 검증 실패: cc=%s h=%s s=%s shop=%s",
            cc_id, h_id, s_id, shop_id,
        )
        raise HTTPException(status_code=401, detail="유효하지 않은 매장 토큰")

    ctx = {
        "cc_id":   cc_id,
        "h_id":    h_id,
        "s_id":    s_id,
        "shop_id": shop_id,
        # save_*() 등이 username NOT NULL 요구 → 'kiosk' 고정값 (감사 로그용)
        "username": "kiosk",
    }
    _cache_put(cc_id, token, ctx)
    return ctx


# ── FastAPI 의존성: 매장 컨텍스트 기반 DB 연결 ─────────────
# common_db.get_db() 는 Request 세션에서 cc_id를 추출하지만,
# 매장 직접 호출은 세션이 없으므로 헤더의 cc_id 를 사용한다.
def get_shop_db(ctx: dict = Depends(verify_shop_token)) -> Generator[pyodbc.Connection, None, None]:
    """매장 컨텍스트의 cc_id 에 해당하는 풀에서 연결을 빌린다."""
    from common_db import _get_pool, QUERY_TIMEOUT  # 순환참조 회피

    pool = _get_pool(ctx["cc_id"])
    conn = pool.acquire()
    try:
        try:
            conn.timeout = QUERY_TIMEOUT
        except Exception:
            pass
        yield conn
    finally:
        try:
            conn.timeout = 0
        except Exception:
            pass
        pool.release(conn)
