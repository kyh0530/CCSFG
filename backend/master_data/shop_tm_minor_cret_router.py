"""
shop_tm_minor_cret_router.py  –  기본환경관리 > 시간대 등록 API (PB w_shop_tm_minor_cret 그대로)  [CCSFG 2026-11-12 다시 만듦]
  GET  /api/shop-tm-minor-cret/tab?tab=tm|mr&h_id&s_id&live   조회 (tm 시간 관리 · mr 시간 분류 관리)
  POST /api/shop-tm-minor-cret/save    {tab, h_id, s_id, rows}  새 줄(_new)·고친 줄
  POST /api/shop-tm-minor-cret/delete  {tab, h_id, s_id, row}   저장된 줄 지우기
DB: shop_tm_minor_cret_db.py · 권한: 관리자 A·본사 H 계정(+ CC 계정)만 (PB open) + 계정 범위
(예전 webCC API /list·/shop-sel·/distribute(매장 분배)는 PB 에 없는 기능이라 없앰 — PB 는 브랜드 공통 'ALL' 만)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from master_data.shop_tm_minor_cret_db import DW, delete, fetch_tab, save

router = APIRouter(prefix="/api/shop-tm-minor-cret", tags=["시간대 등록"])


def _session(request: Request, tab: str, h_id: str, s_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not (is_cc_user(session) or str(session.get("ccu_st") or "") in ("A", "H")):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")   # PB open f_msg(201)
    if tab not in DW:
        raise HTTPException(status_code=400, detail="탭 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    check_session_scope(session, h_id, s_id, "ALL")
    return session


@router.get("/tab")
def get_tab(request: Request, tab: str = Query(..., description="tm 시간 관리 · mr 시간 분류 관리"),
            h_id: str = Query(..., description="본사 ID"), s_id: str = Query(..., description="브랜드 ID"),
            live: str = Query("Y", description="전체조회 Y/N (PB 기본 체크)"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, tab, h_id, s_id)
    try:
        return fetch_tab(conn, tab, h_id, s_id, "Y" if live == "Y" else "N")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    tab, h_id, s_id = str(body.get("tab") or ""), str(body.get("h_id") or ""), str(body.get("s_id") or "")
    session = _session(request, tab, h_id, s_id)
    try:
        return save(conn, tab, h_id, s_id, list(body.get("rows") or []), session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/delete")
def post_delete(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    tab, h_id, s_id = str(body.get("tab") or ""), str(body.get("h_id") or ""), str(body.get("s_id") or "")
    _session(request, tab, h_id, s_id)
    try:
        return delete(conn, tab, h_id, s_id, dict(body.get("row") or {}))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
