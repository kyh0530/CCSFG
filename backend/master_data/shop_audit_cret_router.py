"""매장 체크리스트 등록 - FastAPI 라우터 (w_shop_audit_cret)"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.shop_audit_cret_db import (
    fetch_major_dddw, fetch_minor_dddw,
    fetch_audit_list, save_audit_rows, delete_audit_row,
    fetch_minor_list, save_minor_rows, delete_minor_row,
    fetch_major_list, save_major_rows, delete_major_row,
)

router = APIRouter(prefix="/api/shop-audit-cret", tags=["매장 체크리스트 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 드롭다운 ─────────────────────────────────────────────────

@router.get("/major-dddw")
def get_major_dddw(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    st:   str = Query("A", description="A=전체, T=시간, D=일, W=주, M=월"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_major_dddw(conn, h_id, s_id, st)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 드롭다운 조회 오류: {e}") from e


@router.get("/minor-dddw")
def get_minor_dddw(
    request: Request,
    h_id:    str = Query(...),
    s_id:    str = Query(...),
    samj_id: str = Query("", description="중분류 ID (빈값=전체)"),
    st:      str = Query("A"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_dddw(conn, h_id, s_id, samj_id, st)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 드롭다운 조회 오류: {e}") from e


# ── 탭1: 체크리스트 (shop_audit) ─────────────────────────────

@router.get("/audit-list")
def get_audit_list(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_audit_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"체크리스트 조회 오류: {e}") from e


class AuditSaveRequest(BaseModel):
    rows: List[dict]
    h_id: str
    s_id: str


@router.post("/audit-save")
def post_audit_save(
    request: Request, body: AuditSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_audit_rows(conn, body.rows, username, body.h_id, body.s_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"체크리스트 저장 오류: {e}") from e


class AuditDeleteRequest(BaseModel):
    h_id:  str
    s_id:  str
    sa_st: str
    sa_no: int


@router.post("/audit-delete")
def post_audit_delete(
    request: Request, body: AuditDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_audit_row(conn, body.h_id, body.s_id, body.sa_st, body.sa_no)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"체크리스트 삭제 오류: {e}") from e


# ── 탭2: 체크 소분류 (shop_audit_minor) ──────────────────────

@router.get("/minor-list")
def get_minor_list(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


class MinorSaveRequest(BaseModel):
    rows: List[dict]
    h_id: str
    s_id: str


@router.post("/minor-save")
def post_minor_save(
    request: Request, body: MinorSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_minor_rows(conn, body.rows, username, body.h_id, body.s_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 저장 오류: {e}") from e


class MinorDeleteRequest(BaseModel):
    h_id:    str
    s_id:    str
    samr_id: str


@router.post("/minor-delete")
def post_minor_delete(
    request: Request, body: MinorDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_minor_row(conn, body.h_id, body.s_id, body.samr_id)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 삭제 오류: {e}") from e


# ── 탭3: 체크 중분류 (shop_audit_major) ──────────────────────

@router.get("/major-list")
def get_major_list(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_major_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 조회 오류: {e}") from e


class MajorSaveRequest(BaseModel):
    rows: List[dict]
    h_id: str
    s_id: str


@router.post("/major-save")
def post_major_save(
    request: Request, body: MajorSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_major_rows(conn, body.rows, username, body.h_id, body.s_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 저장 오류: {e}") from e


class MajorDeleteRequest(BaseModel):
    h_id:    str
    s_id:    str
    samj_id: str


@router.post("/major-delete")
def post_major_delete(
    request: Request, body: MajorDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_major_row(conn, body.h_id, body.s_id, body.samj_id)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 삭제 오류: {e}") from e
