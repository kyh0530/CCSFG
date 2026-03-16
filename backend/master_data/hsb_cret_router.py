"""본사/브랜드/지사 등록 - FastAPI 라우터 (w_hsb_cret)"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.hsb_cret_db import (
    fetch_hq_list, fetch_hq_select,
    fetch_sub_list, fetch_sub_select,
    fetch_branch_list,
    save_hq_rows, delete_hq,
    save_sub_rows, delete_sub,
    save_branch_rows, delete_branch,
)

router = APIRouter(prefix="/api/hsb-cret", tags=["본사/브랜드/지사 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 본사 목록 조회 ──────────────────────────────────────────
@router.get("/hq")
def get_hq_list(
    request: Request,
    live_yn: str = Query("N", description="Y=사용만, N=전체"),
    p_id:    str = Query("",  description="대리점 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_hq_list(conn, live_yn, p_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"본사 목록 조회 오류: {e}") from e


# ── 본사 드롭다운 (Tab2·Tab3 선택용) ────────────────────────
@router.get("/hq-select")
def get_hq_select(
    request: Request,
    p_id: str = Query("", description="대리점 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_hq_select(conn, p_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"본사 드롭다운 조회 오류: {e}") from e


# ── 브랜드 목록 조회 ────────────────────────────────────────
@router.get("/sub")
def get_sub_list(
    request: Request,
    h_id:    str = Query("",  description="본사 ID (빈값=전체)"),
    live_yn: str = Query("N", description="Y=사용만, N=전체"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_sub_list(conn, h_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브랜드 목록 조회 오류: {e}") from e


# ── 브랜드 드롭다운 (Tab3 선택용) ──────────────────────────
@router.get("/sub-select")
def get_sub_select(
    request: Request,
    h_id: str = Query("", description="본사 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_sub_select(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브랜드 드롭다운 조회 오류: {e}") from e


# ── 지사 목록 조회 ──────────────────────────────────────────
@router.get("/branch")
def get_branch_list(
    request: Request,
    h_id:    str = Query("",  description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    live_yn: str = Query("N", description="Y=사용만, N=전체"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_branch_list(conn, h_id, s_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"지사 목록 조회 오류: {e}") from e


# ── 본사 저장 ───────────────────────────────────────────────
class HqSaveRequest(BaseModel):
    rows: List[dict]
    p_id: str = ""


@router.post("/hq/save")
def post_save_hq(
    request: Request,
    body: HqSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_hq_rows(conn, body.rows, username, body.p_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"본사 저장 오류: {e}") from e


# ── 본사 삭제 ───────────────────────────────────────────────
class HqDeleteRequest(BaseModel):
    h_id: str


@router.post("/hq/delete")
def post_delete_hq(
    request: Request,
    body: HqDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_hq(conn, body.h_id)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"본사 삭제 오류: {e}") from e


# ── 브랜드 저장 ─────────────────────────────────────────────
class SubSaveRequest(BaseModel):
    rows: List[dict]


@router.post("/sub/save")
def post_save_sub(
    request: Request,
    body: SubSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_sub_rows(conn, body.rows, username)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브랜드 저장 오류: {e}") from e


# ── 브랜드 삭제 ─────────────────────────────────────────────
class SubDeleteRequest(BaseModel):
    h_id: str
    s_id: str


@router.post("/sub/delete")
def post_delete_sub(
    request: Request,
    body: SubDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_sub(conn, body.h_id, body.s_id)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브랜드 삭제 오류: {e}") from e


# ── 지사 저장 ───────────────────────────────────────────────
class BranchSaveRequest(BaseModel):
    rows: List[dict]


@router.post("/branch/save")
def post_save_branch(
    request: Request,
    body: BranchSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_branch_rows(conn, body.rows, username)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"지사 저장 오류: {e}") from e


# ── 지사 삭제 ───────────────────────────────────────────────
class BranchDeleteRequest(BaseModel):
    h_id: str
    s_id: str
    b_id: str


@router.post("/branch/delete")
def post_delete_branch(
    request: Request,
    body: BranchDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_branch(conn, body.h_id, body.s_id, body.b_id)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"지사 삭제 오류: {e}") from e
