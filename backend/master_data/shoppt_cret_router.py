"""
shoppt_cret_router.py  –  매장 유형 등록 API  [CCSFG 2026-10-29]
PB 원본: w_shoppt_cret / DB: shoppt_cret_db.py
  GET  /api/shoppt-cret/list?h_id=&live_all=
  POST /api/shoppt-cret/save      새 줄·고친 줄
  POST /api/shoppt-cret/delete    한 줄 삭제 (PB ue_delete — 확인 후 바로)
권한: 로그인 + PB open 처럼 관리자·대리점·본사 계정(ccu_st A·P·H, CC 계정 포함)만 + 본사 범위(check_session_scope)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from master_data.shoppt_cret_db import delete, fetch, save

router = APIRouter(prefix="/api/shoppt-cret", tags=["매장 유형 등록"])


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


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"),
             live_all: bool = Query(False, description="전체조회 — 사용 안 함 포함 (PB cbx_live)"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch(conn, h_id, live_all)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows}"""
    h_id = str(body.get("h_id") or "").strip()
    session = _session(request, h_id)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save(conn, h_id, session.get("username", ""), rows)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/delete")
def post_delete(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, shoppt_id}"""
    h_id = str(body.get("h_id") or "").strip()
    _session(request, h_id)
    sid = str(body.get("shoppt_id") or "").strip()
    if not sid:
        raise HTTPException(status_code=400, detail="선택된 항목이 없습니다.")
    try:
        return {"deleted": delete(conn, h_id, sid)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
