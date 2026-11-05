"""
customer_pick_router.py  –  '왼쪽 고객 찾기 + 오른쪽 탭' 고객 화면 공통 API  [CCSFG 2026-10-20]
DB: customer_rtv_common.py / 화면: frontend/src/CustomerPickRtv.jsx
사용: 구매 내역 분석(PB w_customer_bsn_goods_rtv) · 고객 선/미수 현황(w_customer_tick_rtv) · 고객 포인트 현황(w_customer_pnt_rtv)
  GET /customers : 왼쪽 고객 목록 (PB dw_cs)
  GET /goods     : '구매 상품 합계' 탭 (PB d_customer_entry_goods_rtv — 세 화면 같은 DataWindow·같은 인자)
화면마다 다른 '내역' 탭은 각 화면 라우터(/entries).
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_rtv_common import (can_unmask, check_customer, fetch_goods, scope_shop, search_customers,
                                          session_of, want_unmask)

router = APIRouter(prefix="/api/customer-pick", tags=["고객 찾기 공통"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/customers")
def get_customers(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
                  csmr_id: str = Query("", description="고객 분류"),
                  kw_nm: str = Query(""), kw_tel: str = Query(""), kw_id: str = Query("", description="고객ID 포함 (고객 포인트 현황)"),
                  live: str = Query("A", description="A 전체 / Y 가입 / N 탈퇴 (고객 포인트 현황)"),
                  unmask: str = Query("N"), conn: pyodbc.Connection = Depends(get_db)):
    session = session_of(request)
    do_unmask = want_unmask(session, unmask)
    h_id, s_id, shop_id = scope_shop(session, h_id, s_id, shop_id)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        d = search_customers(conn, h_id, s_id, shop_id or "ALL", csmr_id or "", live if live in ("Y", "N") else "A",
                             kw_nm.strip(), kw_tel.strip(), kw_id.strip(), do_unmask)
        d["can_unmask"] = can_unmask(session)
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"고객 조회 오류: {e}") from e


@router.get("/goods")
def get_goods(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
              cs_id: str = Query(...), fm_dt: str = Query(...), to_dt: str = Query(...),
              conn: pyodbc.Connection = Depends(get_db)):
    session = session_of(request)
    check_customer(conn, session, h_id, cs_id)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    h_id, s_id, shop_id = scope_shop(session, h_id, s_id, shop_id)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    try:
        return fetch_goods(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, cs_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
