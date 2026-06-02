"""
shop_token_auth.py — 매장(키오스크/태블릿/QR 등) 직접 호출용 토큰 인증

목적:
  CubeStation·CubeKiosk·CubeQR 가 webCC API 를 호출할 때 세션 로그인 없이
  매장 단위 토큰으로 인증한다.
  단말 종류에 따라 SHOP 테이블의 별도 토큰 컬럼을 사용:
    - CUBESTATION (기본) → SHOP_API_TOKEN
    - CUBEQR              → SHOP_QR_API_TOKEN

  헤더:
    X-Shop-Token : 매장 토큰 (랜덤 hex/UUID 등 64자 이내)
    X-CC-Id      : 센터 ID (예: CC1, CC-AK)
    X-H-Id       : 본사 ID
    X-S-Id       : 브랜드 ID
    X-Shop-Id    : 매장 ID
    X-Shop-App   : 단말 종류 (CUBESTATION|CUBEQR, 미지정 시 CUBESTATION) — 선택

  검증 방식:
    SELECT 1 FROM SHOP WHERE H_ID=? AND S_ID=? AND SHOP_ID=? AND {token_col}=?
    매 요청마다 SQL 호출은 부담이므로 60초 인메모리 캐시.
    캐시 키는 (cc_id, app, token) — 같은 토큰이라도 단말 구분.
    캐시는 토큰 회수 시 운영자가 webCC 재시작 또는 60초 대기로 무효화.

  토큰 발급:
    - CUBESTATION: 매장 PC 첫 실행 시 webCC SQL Server 에 직접 접속하여
      NEWID() 로 채움 (shop_token_bootstrap.py). webCC HTTP 측은 발급 API
      를 노출하지 않음 (deterministic 위조 방지).
    - CUBEQR: 운영자가 ShopCret 화면의 [QR 토큰 발급] 버튼으로 발급.
      세션 로그인한 관리자만 호출 가능 → 위조 우려 없음.

비고:
  - 마스터 수신(master_sync.py) 은 SHOP 테이블을 동기화 대상에 포함하지
    않으므로 토큰이 매장 로컬 MariaDB 로 유출되지 않는다.
  - 회수: UPDATE SHOP SET {token_col}=NULL → 해당 단말 다음 호출 시 401.
  - 라우터별 단말 강제: 매개변수 app= 으로 verify_shop_token 을 wrap 한
    require_app("CUBEQR") 등을 Depends 로 사용.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Generator

import pyodbc
from fastapi import Depends, Header, HTTPException

logger = logging.getLogger(__name__)


# ── 단말 종류 → 토큰 컬럼 매핑 ────────────────────────────
# 새 단말 추가 시 여기에만 추가하면 됨 (DDL + 이 dict).
_APP_TOKEN_COLUMN: dict[str, str] = {
    "CUBESTATION": "SHOP_API_TOKEN",
    "CUBEQR":      "SHOP_QR_API_TOKEN",
}
# 감사 로그(reg_user/upd_user) 용 username — 단말 구분.
_APP_USERNAME: dict[str, str] = {
    "CUBESTATION": "kiosk",
    "CUBEQR":      "cubeqr",
}
_DEFAULT_APP = "CUBESTATION"


def _normalize_app(raw: str | None) -> str:
    """헤더 값을 정규화. 미지정/공백 → 기본값(CUBESTATION). 알 수 없는 값은 그대로
    반환하여 _verify_in_db 단계에서 거부되도록 함."""
    v = (raw or "").strip().upper()
    return v or _DEFAULT_APP


# ── 캐시 (cc_id, app, token) → ctx ─────────────────────────
# 60초 TTL. 매장 토큰 회수 시 최대 60초 후에 적용됨.
_CACHE_TTL_SEC = 60
_cache: dict[tuple[str, str, str], tuple[float, dict]] = {}
_cache_lock = threading.Lock()


def _cache_get(cc_id: str, app: str, token: str) -> dict | None:
    key = (cc_id, app, token)
    with _cache_lock:
        v = _cache.get(key)
        if not v:
            return None
        ts, ctx = v
        if (time.time() - ts) > _CACHE_TTL_SEC:
            _cache.pop(key, None)
            return None
        return ctx


def _cache_put(cc_id: str, app: str, token: str, ctx: dict) -> None:
    key = (cc_id, app, token)
    with _cache_lock:
        _cache[key] = (time.time(), ctx)
        # 캐시 크기 제한 — 폭주 시 메모리 보호. 단순 LRU 대신 임계 도달 시 절반 제거.
        if len(_cache) > 5000:
            for k in list(_cache.keys())[: len(_cache) // 2]:
                _cache.pop(k, None)


def _cache_invalidate(cc_id: str, app: str, token: str) -> None:
    with _cache_lock:
        _cache.pop((cc_id, app, token), None)


# ── DB 조회: SHOP.{token_col} 검증 ─────────────────────────
def _verify_in_db(cc_id: str, h_id: str, s_id: str, shop_id: str,
                  app: str, token: str) -> bool:
    """SHOP 테이블에서 단말별 토큰 일치 여부 확인.

    PK(H_ID, S_ID, SHOP_ID) 시킹 후 컬럼 비교 — 풀스캔 발생 없음.
    예외 발생 시 False 반환 (인증 실패로 처리, 자세한 로그는 logger).
    """
    from common_db import _get_pool, QUERY_TIMEOUT  # 순환참조 회피

    token_col = _APP_TOKEN_COLUMN.get(app)
    if not token_col:
        logger.warning("shop token: 알 수 없는 X-Shop-App=%s", app)
        return False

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
        # token_col 은 화이트리스트(_APP_TOKEN_COLUMN.values) 에서만 옴 → SQL 인젝션 없음.
        cur.execute(
            f"""
            SELECT TOP 1 1
              FROM SHOP WITH(NOLOCK)
             WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
               AND {token_col} IS NOT NULL
               AND {token_col} <> ''
               AND {token_col} = ?
            """,
            (h_id, s_id, shop_id, token),
        )
        row = cur.fetchone()
        return row is not None
    except Exception as e:
        logger.error(
            "shop token DB 검증 실패: cc=%s h=%s s=%s shop=%s app=%s err=%s",
            cc_id, h_id, s_id, shop_id, app, e,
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
    x_shop_app:   str = Header(None, alias="X-Shop-App",  description="단말 종류 (CUBESTATION|CUBEQR, 기본 CUBESTATION)"),
) -> dict:
    """헤더에서 매장 토큰을 추출해 검증하고 매장 컨텍스트 dict 를 반환.

    실패 시 401. 성공 시 라우터에서 ctx['h_id'], ctx['cc_id'], ctx['app'] 등으로 사용.
    """
    cc_id   = (x_cc_id   or "").strip().upper()
    h_id    = (x_h_id    or "").strip()
    s_id    = (x_s_id    or "").strip()
    shop_id = (x_shop_id or "").strip()
    token   = (x_shop_token or "").strip()
    app     = _normalize_app(x_shop_app)

    if not (cc_id and h_id and s_id and shop_id and token):
        raise HTTPException(status_code=400, detail="매장 토큰 헤더 누락")
    if app not in _APP_TOKEN_COLUMN:
        raise HTTPException(status_code=400, detail=f"알 수 없는 X-Shop-App: {app}")

    # 캐시 hit
    cached = _cache_get(cc_id, app, token)
    if cached:
        # 캐시된 컨텍스트의 매장 식별자가 헤더와 일치해야 안전
        # (다른 매장이 같은 토큰을 들고 시도하는 시나리오 방어)
        if (cached.get("h_id") == h_id
            and cached.get("s_id") == s_id
            and cached.get("shop_id") == shop_id
            and cached.get("app") == app):
            return cached
        # 불일치 — 캐시 무효화 후 DB 재검증
        _cache_invalidate(cc_id, app, token)

    # DB 검증
    if not _verify_in_db(cc_id, h_id, s_id, shop_id, app, token):
        # 토큰/매장 불일치 — 토큰 자체는 절대 로그에 남기지 않는다.
        logger.warning(
            "shop token 검증 실패: cc=%s h=%s s=%s shop=%s app=%s",
            cc_id, h_id, s_id, shop_id, app,
        )
        raise HTTPException(status_code=401, detail="유효하지 않은 매장 토큰")

    ctx = {
        "cc_id":   cc_id,
        "h_id":    h_id,
        "s_id":    s_id,
        "shop_id": shop_id,
        "app":     app,
        # save_*() 등이 username NOT NULL 요구 → 단말별 고정값 (감사 로그 구분).
        "username": _APP_USERNAME.get(app, "kiosk"),
    }
    _cache_put(cc_id, app, token, ctx)
    return ctx


def require_app(*allowed_apps: str):
    """특정 단말만 허용하는 Depends 헬퍼.

    사용 예:
        ctx = Depends(require_app("CUBEQR"))   # QR 라우터 전용
        ctx = Depends(require_app("CUBESTATION", "CUBEQR"))  # 둘 다 허용

    인자 없이 호출하면 모든 단말 허용 (verify_shop_token 과 동일).
    """
    allowed = tuple(a.strip().upper() for a in allowed_apps if a)

    def _dep(ctx: dict = Depends(verify_shop_token)) -> dict:
        if allowed and ctx.get("app") not in allowed:
            raise HTTPException(
                status_code=403,
                detail=f"이 엔드포인트는 {', '.join(allowed)} 단말만 접근 가능합니다.",
            )
        return ctx
    return _dep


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


def get_qr_shop_db(ctx: dict = Depends(require_app("CUBEQR"))) -> Generator[pyodbc.Connection, None, None]:
    """CUBEQR 전용 DB 연결 의존성. qr_router 에서 사용.

    verify_shop_token 으로 토큰 검증 + CUBEQR 단말만 허용 + DB 연결까지 묶음.
    """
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
