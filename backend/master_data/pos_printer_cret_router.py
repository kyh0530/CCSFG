"""
pos_printer_cret_router.py  –  포스 프린터 관리 API  [CCSFG 2026-11-05]
PB 원본: w_pos_printer_cret / DB: pos_printer_cret_db.py
  GET  /api/pos-printer-cret/list?h_id=&s_id=&shop_id=&live_all=   프린터 목록 + 드롭다운(연결된 포스·프린터 종류)
  POST /api/pos-printer-cret/save                                  새 줄·고친 줄 (삭제 없음 — PB)
권한: 로그인 + 계정 범위(common_db.check_session_scope — 매장 계정은 자기 매장만). PB 는 권한 검사 없음
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from master_data.pos_printer_cret_db import fetch, save

router = APIRouter(prefix="/api/pos-printer-cret", tags=["포스 프린터 관리"])


def _session(request: Request, h_id: str, s_id: str, shop_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id or s_id == "ALL":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (필수)"),
             shop_id: str = Query("ALL", description="매장 ID"), live_all: bool = Query(True, description="전체조회 (PB cbx_live, 처음 켜짐)"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, shop_id)
    try:
        return fetch(conn, h_id, s_id, shop_id, live_all)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, shop_id, rows[{_line, _new, pprt_id, 칸…}]}"""
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    shop_id = str(body.get("shop_id") or "ALL").strip() or "ALL"
    session = _session(request, h_id, s_id, shop_id)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save(conn, h_id, s_id, shop_id, session.get("username", ""), rows)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
