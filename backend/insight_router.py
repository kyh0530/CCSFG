"""
insight_router.py  -  [CCSFG 2026-12-07] '오늘 봐야 할 것' 이상 신호 API / DB: insight_db.py / 화면: InsightCards.jsx (대시보드 아래)
  GET /api/insight/anomaly?h_id=&s_id=&shop_id=&base_dt=   (base_dt 비우면 어제)
범위: common_db.check_session_scope · 매장 계정(S/U)은 403 (사용자 지시 2026-12-07, 화면도 숨김). 지난 날짜 마감 집계라 5분 캐시(대시보드와 같음).
"""

import threading
import time
from datetime import date, timedelta

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from insight_db import fetch_anomalies

router = APIRouter(prefix="/api/insight", tags=["이상 신호"])

_cache: dict = {}
_lock = threading.Lock()
_TTL = 300


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/anomaly")
def get_anomaly(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query("", description="브랜드 ID (비우면 본사 전체)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    base_dt: str = Query("", description="기준일 YYYY-MM-DD (비우면 어제)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _session(request)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    if session.get("ccu_st", "") in ("S", "U"):          # 사용자 지시(2026-12-07): 다른 매장과 비교되는 민감한 내용이라 매장 계정에는 보여 주지 않는다
        raise HTTPException(status_code=403, detail="매장 계정은 볼 수 없습니다.")
    base = base_dt or (date.today() - timedelta(days=1)).isoformat()
    if base >= date.today().isoformat():
        raise HTTPException(status_code=400, detail="기준일은 어제까지 고를 수 있습니다 (마감된 날만).")
    key = (session.get("cc_id", ""), h_id, s_id, shop_id or "ALL", base)
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < _TTL:
            return hit[1]
    try:
        res = fetch_anomalies(conn, h_id, s_id, shop_id or "ALL", base)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"이상 신호 조회 오류: {e}") from e
    with _lock:
        if len(_cache) > 500:
            _cache.clear()
        _cache[key] = (now, res)
    return res
