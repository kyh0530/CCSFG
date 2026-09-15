"""
매장 설정 다운로드용 토큰 인증 (CUBE_ACCDT 기준)

기존 shop_token_auth.py 를 쓰지 못하는 이유
  그쪽은 센터 업무 DB의 SHOP.SHOP_API_TOKEN 을 조회한다(shop_token_auth.py:111-160).
  ASP(중앙 매출연동)를 쓰지 않는 매장은 센터 SHOP 행이 아예 없어 항상 401 이 된다.
  이 흐름의 존재 이유가 바로 그 매장들이므로 인증 DB 기준 인증을 따로 둔다.
  기존 파일을 고치지 않는다 — 두 인증 계약이 섞이면 안 된다.

헤더
  X-Accdt-Id    : 로컬 cube_accdt.accdt_id   (= SHOP.SHOP_ACCDT_ID)
  X-Shop-Biz-No : 로컬 cube_accdt.biz_no     (= SHOP.SHOP_ID — 매장코드가 아니라 사업자번호)
  X-Cfg-Token   : SHOP.SHOP_CFG_TOKEN
  X-Tool-Ver    : CubeStation 버전 (선택, 이력용)
  X-Pos-Id      : POS 아이디 (선택, 이력용)

캐시
  매 요청마다 SQL 을 치면 전 매장 5분 폴링이 그대로 부하가 되므로 60초 캐시한다.
  구조는 shop_token_auth.py:75-104 를 복제. 토큰 회수는 최대 60초 뒤에 적용된다.
"""
from __future__ import annotations

import logging
import threading
import time

from fastapi import Header, HTTPException

from shop_cfg.cfg_accdt_db import accdt_conn

logger = logging.getLogger("shop_cfg.auth")

_CACHE_TTL_SEC = 60
_cache: dict = {}
_cache_lock = threading.Lock()


def _cache_get(accdt_id: str, token: str):
    with _cache_lock:
        v = _cache.get((accdt_id, token))
        if not v:
            return None
        ts, ctx = v
        if (time.time() - ts) > _CACHE_TTL_SEC:
            _cache.pop((accdt_id, token), None)
            return None
        return ctx


def _cache_put(accdt_id: str, token: str, ctx: dict) -> None:
    with _cache_lock:
        _cache[(accdt_id, token)] = (time.time(), ctx)
        if len(_cache) > 5000:      # 폭주 시 메모리 보호
            for k in list(_cache.keys())[: len(_cache) // 2]:
                _cache.pop(k, None)


def invalidate(accdt_id: str) -> None:
    """토큰 재발급·회수 직후 호출해 캐시를 즉시 끊는다."""
    with _cache_lock:
        for k in [k for k in _cache if k[0] == accdt_id]:
            _cache.pop(k, None)


def _verify_in_db(accdt_id: str, biz_no: str, token: str) -> dict | None:
    """인증 DB 매장 테이블에서 토큰 일치 확인.

    IX_SHOP_ACCDT_ID 를 타므로 풀스캔이 없다 (shop_cfg_token_alter.sql).
    실패 시 None. 토큰 자체는 절대 로그에 남기지 않는다.
    """
    conn = None
    try:
        conn = accdt_conn()
        cur = conn.cursor()
        cur.execute(
            """
            SELECT TOP 1 SHOP_ACCDT_ID, SHOP_ID, SHOP_ID_SPLIT_NO, SHOP_NM,
                   SHOP_BIZ_NO, P_ID, H_ID, S_ID
              FROM SHOP WITH(NOLOCK)
             WHERE SHOP_ACCDT_ID = ? AND SHOP_ID = ?
               AND SHOP_CFG_TOKEN IS NOT NULL AND SHOP_CFG_TOKEN <> ''
               AND SHOP_CFG_TOKEN = ?
               AND ISNULL(LIVE_YN, 'N') = 'Y'
               AND ISNULL(SHOP_STOP_YN, 'N') <> 'Y'
            """,
            (accdt_id, biz_no, token),
        )
        row = cur.fetchone()
        if not row:
            return None
        return {
            "accdt_id": row[0], "biz_no": row[1], "split_no": row[2],
            "shop_nm": row[3], "shop_biz_no": row[4], "p_id": row[5],
            "h_id": row[6], "s_id": row[7],
            "username": "cubestation",   # 이력 감사용 고정값
        }
    except Exception as e:      # noqa: BLE001
        logger.error("설정 토큰 검증 실패: accdt=%s biz=%s err=%s", accdt_id, biz_no, e)
        return None
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


def verify_cfg_token(
    x_accdt_id: str = Header(..., alias="X-Accdt-Id", description="인증 아이디"),
    x_shop_biz_no: str = Header(..., alias="X-Shop-Biz-No", description="사업자번호"),
    x_cfg_token: str = Header(..., alias="X-Cfg-Token", description="설정 토큰"),
    x_tool_ver: str = Header(None, alias="X-Tool-Ver", description="CubeStation 버전"),
    x_pos_id: str = Header(None, alias="X-Pos-Id", description="POS 아이디"),
) -> dict:
    """FastAPI 의존성. 실패 시 401, 성공 시 매장 컨텍스트 dict."""
    accdt_id = (x_accdt_id or "").strip()
    biz_no = (x_shop_biz_no or "").strip()
    token = (x_cfg_token or "").strip()

    if not (accdt_id and biz_no and token):
        raise HTTPException(status_code=400, detail="인증 헤더가 없습니다.")

    ctx = _cache_get(accdt_id, token)
    if ctx and ctx.get("biz_no") == biz_no:
        return {**ctx, "tool_ver": (x_tool_ver or "").strip(),
                "pos_id": (x_pos_id or "").strip()}

    ctx = _verify_in_db(accdt_id, biz_no, token)
    if not ctx:
        logger.warning("설정 토큰 인증 실패: accdt=%s biz=%s", accdt_id, biz_no)
        raise HTTPException(status_code=401, detail="유효하지 않은 매장 토큰")

    _cache_put(accdt_id, token, ctx)
    return {**ctx, "tool_ver": (x_tool_ver or "").strip(),
            "pos_id": (x_pos_id or "").strip()}
