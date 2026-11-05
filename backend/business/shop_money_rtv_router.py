"""
shop_money_rtv_router.py  –  시재금 현황 API  [CCSFG 2026-10-22]
PB 원본: w_shop_money_rtv / DB: shop_money_rtv_db.py — 현금흐름·시재금 현황·시재금 보유액 조회 + 시재금 보유액 저장(2026-10-23)
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from business.shop_money_rtv_db import FLOW_DW, fetch_flow, fetch_keep, fetch_now, save_keep

router = APIRouter(prefix="/api/shop-money", tags=["시재금 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _check(request: Request, h_id: str, s_id: str, shop_id: str) -> None:
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")


@router.get("/flow")
def get_flow(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
             fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="종료일"),
             kind: str = Query("day", description="day 일자별 · sum 합계"),
             conn: pyodbc.Connection = Depends(get_db)):
    _check(request, h_id, s_id, shop_id)
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if fm_dt > to_dt:
        raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    if kind not in FLOW_DW:
        raise HTTPException(status_code=400, detail="구분 값 오류")
    try:
        return fetch_flow(conn, h_id, s_id or "", shop_id or "ALL", fm_dt, to_dt, kind)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/now")
def get_now(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
            shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), fm_dt: str = Query(..., description="일자"),
            conn: pyodbc.Connection = Depends(get_db)):
    _check(request, h_id, s_id, shop_id)
    if not _DT.fullmatch(fm_dt or ""):
        raise HTTPException(status_code=400, detail="일자 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_now(conn, h_id, s_id or "", shop_id or "ALL", fm_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/keep")
def get_keep(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             b_id: str = Query("", description="지사 ID"), shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
             conn: pyodbc.Connection = Depends(get_db)):
    _check(request, h_id, s_id, shop_id)
    try:
        return fetch_keep(conn, h_id, s_id or "", b_id or "", shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/keep/save")
def post_keep_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows: [{s_id, shop_id, shop_nm, shop_bs_amt}]} — 탭 '시재금 보유액' 저장"""
    session = _session(request)
    # PB ue_save: ccu_st 'A'·'P' 또는 dpte_admin_yn 'Y' 만 (CC 계정은 통과)
    if not (is_cc_user(session) or session.get("ccu_st") in ("A", "P")
            or str(session.get("dpte_admin_yn") or "N").upper() == "Y"):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    try:
        return save_keep(conn, h_id, rows, lambda h, s, shop: check_session_scope(session, h, s, shop))
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
