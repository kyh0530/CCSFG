"""
unit_cret_router.py  –  단위 등록 API  [CCSFG 2026-10-28]
PB 원본: w_unit_cret / DB: unit_cret_db.py
  GET  /api/unit-cret/list?h_id=&s_id=&shop_id=&live_all=
  POST /api/unit-cret/save        새 줄·고친 줄 (삭제 없음 — PB)
권한: 로그인 + 계정 범위(common_db.check_session_scope) — 매장 계정은 자기 매장만
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from master_data.unit_cret_db import fetch, save

router = APIRouter(prefix="/api/unit-cret", tags=["단위 등록"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _need(h_id: str, s_id: str):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id or s_id == "ALL":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (필수)"),
             shop_id: str = Query("ALL", description="매장 ID (ALL=브랜드 공통 단위)"),
             live_all: bool = Query(False, description="전체조회 — 사용 안 함 포함 (PB cbx_live)"),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need(h_id, s_id)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch(conn, h_id, s_id, shop_id, live_all)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, shop_id, rows(새 줄·고친 줄)}"""
    session = _session(request)
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    shop_id = str(body.get("shop_id") or "ALL").strip() or "ALL"
    _need(h_id, s_id)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    check_session_scope(session, h_id, s_id, shop_id)
    try:
        return save(conn, h_id, s_id, shop_id, session.get("username", ""), rows)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
