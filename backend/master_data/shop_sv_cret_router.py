"""
shop_sv_cret_router.py  –  슈퍼바이저 관리 API  [CCSFG 2026-10-29]
PB 원본: w_shop_sv_cret / DB: shop_sv_cret_db.py
  GET  /api/shop-sv/users?h_id=   왼쪽 슈퍼바이저 계정
  GET  /api/shop-sv/shops?h_id=   가운데 본사 매장 (사용 중)
  GET  /api/shop-sv/list?h_id=    오른쪽 관리 매장 (본사 전체 — 화면이 고른 슈퍼바이저로 거름)
  POST /api/shop-sv/save          관리 매장 추가·삭제
권한: PB open — 관리자·대리점·본사 계정(A·P·H, CC 포함)만, 그 외 '사용 권한이 없습니다.' + 계정 범위(check_session_scope)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from master_data.shop_sv_cret_db import fetch_list, fetch_shops, fetch_users, save

router = APIRouter(prefix="/api/shop-sv", tags=["슈퍼바이저 관리"])


def _session(request: Request, h_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not (is_cc_user(session) or str(session.get("ccu_st") or "") in ("A", "P", "H")):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")   # PB open 문구
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, str(session.get("s_id") or ""), "ALL")
    return session


@router.get("/users")
def get_users(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_users(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/shops")
def get_shops(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_shops(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_list(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, adds[{ccu_id, s_id, shop_id, sort_no}], deletes[{ccu_id, s_id, shop_id}]}"""
    h_id = str(body.get("h_id") or "").strip()
    session = _session(request, h_id)
    adds, deletes = body.get("adds") or [], body.get("deletes") or []
    if not adds and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save(conn, h_id, session.get("username", ""), adds, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
