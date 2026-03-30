"""
CC보안그룹메뉴 등록 (m_sct_dp_cret) 라우터
- Tab1: 보안그룹 ↔ 메뉴 매칭 (SECURITY_DISPLAY)
- Tab2: 보안그룹 CRUD (SECURITY)
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from sct_dp_cret_db import (
    fetch_sct_combo,
    fetch_menu_with_sct,
    save_sct_dp,
    fetch_sct_list,
    save_sct_rows,
    delete_sct,
)

router = APIRouter(prefix="/api/sct-dp", tags=["보안그룹메뉴등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ─── [Tab1] 보안그룹 콤보 ───
@router.get("/sct-combo")
def get_sct_combo(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_sct_combo(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"보안그룹 콤보 조회 오류: {e}") from e


# ─── [Tab1] 메뉴 + 매칭 조회 ───
@router.get("/menu-match")
def get_menu_match(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    sct_id: str = Query(..., description="보안그룹 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_menu_with_sct(conn, h_id, sct_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"메뉴 매칭 조회 오류: {e}") from e


# ─── [Tab1] 메뉴 매칭 저장 ───
@router.post("/menu-match/save")
def post_menu_match_save(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    h_id = payload.get("h_id", "")
    sct_id = payload.get("sct_id", "")
    rows = payload.get("rows", [])

    if not h_id or not sct_id:
        raise HTTPException(status_code=400, detail="필수 파라미터 누락 (h_id, sct_id)")

    try:
        cnt = save_sct_dp(conn, h_id, sct_id, rows, username)
        return {"ok": True, "count": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"메뉴 매칭 저장 오류: {e}") from e


# ─── [Tab2] 보안그룹 목록 조회 ───
@router.get("/sct-list")
def get_sct_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_sct_list(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"보안그룹 조회 오류: {e}") from e


# ─── [Tab2] 보안그룹 저장 ───
@router.post("/sct-list/save")
def post_sct_save(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    h_id = payload.get("h_id", "")
    rows = payload.get("rows", [])

    if not h_id:
        raise HTTPException(status_code=400, detail="필수 파라미터 누락 (h_id)")
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")

    try:
        result = save_sct_rows(conn, h_id, rows, username)
        return {"ok": True, **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"보안그룹 저장 오류: {e}") from e


# ─── [Tab2] 보안그룹 삭제 ───
@router.post("/sct-list/delete")
def post_sct_delete(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    h_id = payload.get("h_id", "")
    sct_id = payload.get("sct_id", "")

    if not h_id or not sct_id:
        raise HTTPException(status_code=400, detail="필수 파라미터 누락")

    try:
        cnt = delete_sct(conn, h_id, sct_id)
        return {"ok": True, "deleted": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"보안그룹 삭제 오류: {e}") from e
