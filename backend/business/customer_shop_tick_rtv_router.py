"""
customer_shop_tick_rtv_router.py  –  매장 선/미수 현황 API
PB 원본: w_customer_shop_tick_rtv (+ 팝업 w_customer_shop_tick_rtv_pop) / DB: customer_shop_tick_rtv_db.py

개인정보 권한은 webCC 고객관리(master_data/customer_cret_router.py)와 같은 함수 (가입 고객 분석과 같음):
  _can_unmask(원본 보기 권한자) · _scope_shop_user(매장 S·U 계정 매장 고정)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_shop_tick_rtv_db import fetch_pop, fetch_tab
from business.customer_rtv_common import session_of as _session, want_unmask as _unmask   # 인증·원본 보기 공통

router = APIRouter(prefix="/api/customer-shop-tick", tags=["매장 선/미수 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")
_CRG = {"S", "C", "D", "O"}   # 사용·현금·카드·온라인 (PB cbx_crg tag)


@router.get("/list")
def get_list(request: Request, tab: int = Query(1, ge=1, le=5),
             h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(""), to_dt: str = Query(""),
             kw_nm: str = Query("", description="고객명 검색 (탭3·4)"), crg: str = Query("", description="결제수단 S,C,D,O (탭3)"),
             nz_bal: str = Query("N"), nz_pre: str = Query("N"), nz_tick: str = Query("N"),
             unmask: str = Query("N"), conn: pyodbc.Connection = Depends(get_db)):
    from master_data.customer_cret_router import _can_unmask, _scope_shop_user
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if tab != 1 and not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    do_unmask = _unmask(session, unmask)
    h_id, s_id, shop_id = _scope_shop_user(session, h_id, s_id, shop_id)
    if tab == 2 and not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402) — 매장별 미수 내역만
    crg_list = [c for c in crg.split(",") if c in _CRG]
    try:
        d = fetch_tab(conn, tab, h_id, s_id or "", shop_id or "ALL", fm_dt, to_dt, kw_nm.strip(), crg_list,
                      nz_bal == "Y", nz_pre == "Y", nz_tick == "Y", do_unmask)
        d["can_unmask"] = _can_unmask(session)
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/pop")
def get_pop(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
            bsn_dt: str = Query(...), bct_no: int = Query(...), unmask: str = Query("N"),
            conn: pyodbc.Connection = Depends(get_db)):
    """탭3 [내역보기] — PB w_customer_shop_tick_rtv_pop (본사·브랜드·매장·일자·번호가 다 있어야 열림)"""
    from master_data.customer_cret_router import _is_shop_locked
    session = _session(request)
    if not (h_id and s_id and shop_id and _DT.fullmatch(bsn_dt[:10]) and bct_no):
        raise HTTPException(status_code=400, detail="내역을 열 수 없습니다. 브랜드를 고르고 다시 조회해 주세요.")
    if _is_shop_locked(session) and shop_id.strip() != (session.get("shop_id") or "").strip():
        raise HTTPException(status_code=403, detail="다른 매장 내역은 볼 수 없습니다.")
    do_unmask = _unmask(session, unmask)
    try:
        return fetch_pop(conn, h_id, s_id, shop_id, bsn_dt[:10], bct_no, do_unmask)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
