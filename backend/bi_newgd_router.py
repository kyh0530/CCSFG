"""
bi_newgd_router.py  -  [CCSFG 2026-12-07] 신메뉴 성적 API / DB: bi_newgd_db.py / 화면: BiNewGoods.jsx
  GET /api/bi/new-goods?h_id=&s_id=&shop_id=&fm_dt=&to_dt=   (상품 등록 기간, 최대 366일) — 주인 계정만
"""

import threading
import time
from datetime import date

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from bi_menu import require_owner
from bi_newgd_db import fetch_new_goods
from common_db import check_session_scope, get_db

router = APIRouter(prefix="/api/bi", tags=["비즈니스 인사이트"])

# 새 상품 일별 판매를 상품 인덱스로 찾는데 인덱스에 금액이 없어 줄마다 원본을 다시 읽는다(신화 214개·4달 약 17초, 2026-12-07 측정
# — 기본 키 경로는 28초로 더 느림). 지난 날짜 마감 자료라 같은 조건은 10분 기억한다.
_cache: dict = {}
_lock = threading.Lock()
_TTL = 600


@router.get("/new-goods")
def get_new_goods(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt: str = Query(..., description="상품 등록 기간 시작 YYYY-MM-DD"),
    to_dt: str = Query(..., description="상품 등록 기간 끝 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = require_owner(request)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        span = (date.fromisoformat(to_dt) - date.fromisoformat(fm_dt)).days
    except ValueError as e:
        raise HTTPException(status_code=400, detail="날짜를 다시 고르세요.") from e
    if span < 0 or span > 366:
        raise HTTPException(status_code=400, detail="기간은 1년 안으로 고르세요.")
    key = (session.get("cc_id", ""), h_id, s_id, shop_id or "ALL", fm_dt, to_dt, date.today().isoformat())
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < _TTL:
            return hit[1]
    try:
        res = fetch_new_goods(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    with _lock:
        if len(_cache) > 100:
            _cache.clear()
        _cache[key] = (now, res)
    return res
