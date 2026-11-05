"""
customer_style_cret_router.py  –  방문객 유형 등록 API  [CCSFG 2026-11-04]
PB 원본: w_customer_style_cret / DB: customer_style_cret_db.py
  GET  /api/customer-style-cret/list?h_id=&s_id=&live_all=
  POST /api/customer-style-cret/save        새 줄·고친 줄
  POST /api/customer-style-cret/delete      한 줄 삭제 (PB ue_delete — 확인 후 바로)
권한: 로그인 + 계정 범위(common_db.check_session_scope, 브랜드 공통 자료라 매장 'ALL' 로 확인 — 매장 계정은 403). PB 는 권한 검사 없음
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from master_data.customer_style_cret_db import delete, fetch, save

router = APIRouter(prefix="/api/customer-style-cret", tags=["방문객 유형 등록"])


def _session(request: Request, h_id: str, s_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id or s_id == "ALL":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)
    check_session_scope(session, h_id, s_id, "ALL")
    return session


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (필수)"),
             live_all: bool = Query(True, description="전체조회 — 사용 안 함 포함 (PB cbx_live, 처음 켜짐)"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id)
    try:
        return fetch(conn, h_id, s_id, live_all)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rows}"""
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    session = _session(request, h_id, s_id)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save(conn, h_id, s_id, session.get("username", ""), rows)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/delete")
def post_delete(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, css_id}"""
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    _session(request, h_id, s_id)
    cid = str(body.get("css_id") or "").strip()
    if not cid:
        raise HTTPException(status_code=400, detail="선택된 항목이 없습니다.")
    try:
        return {"deleted": delete(conn, h_id, s_id, cid)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
