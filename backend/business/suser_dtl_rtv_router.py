"""
suser_dtl_rtv_router.py  –  직원 현황 API  [CCSFG 2026-10-23]
PB 원본: w_suser_dtl_rtv / DB: suser_dtl_rtv_db.py — '직원 내역 조회' /list · [2026-11-13] '직원 권한설정' /open · /open/save
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from business.suser_dtl_rtv_db import fetch_list, fetch_open, save_open

router = APIRouter(prefix="/api/suser-dtl", tags=["직원 현황"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_list(conn, h_id, s_id or "", shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


def _open_session(request: Request, h_id: str, s_id: str, shop_id: str) -> dict:
    """PB open: 관리자 A·대리점 P·매장운영 관리자(shop_admin_yn) 만 '직원 권한설정' 탭 사용 (+CC 계정)"""
    session = _session(request)
    if not (is_cc_user(session) or str(session.get("ccu_st") or "") in ("A", "P") or session.get("shop_admin_yn") == "Y"):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session


@router.get("/open")
def get_open(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), conn: pyodbc.Connection = Depends(get_db)):
    _open_session(request, h_id, s_id, shop_id)
    try:
        return fetch_open(conn, h_id, s_id, shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/open/save")
def post_open_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    h_id, s_id, shop_id = str(body.get("h_id") or ""), str(body.get("s_id") or ""), str(body.get("shop_id") or "ALL")
    session = _open_session(request, h_id, s_id, shop_id)
    try:
        return save_open(conn, h_id, s_id, shop_id, list(body.get("rows") or []), session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
