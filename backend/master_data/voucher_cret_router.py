"""상품권 등록 - FastAPI 라우터 (w_voucher_cret)"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.voucher_cret_db import (
    fetch_minor_dddw,
    fetch_voucher_list,
    save_voucher_rows,
    fetch_voucher_serial_master,
    fetch_serial_list,
    generate_serials,
    issue_serials,
    cancel_serial_issue,
    fetch_minor_list,
    save_minor_rows,
)

router = APIRouter(prefix="/api/voucher-cret", tags=["상품권 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 상품권 분류 드롭다운 ─────────────────────────────────────

@router.get("/minor-dddw")
def get_minor_dddw(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_dddw(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품권 분류 드롭다운 조회 오류: {e}") from e


# ── 탭1: 상품권 목록 조회 ────────────────────────────────────

@router.get("/list")
def get_voucher_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    live_yn: str = Query("A",   description="A=전체, Y=사용, N=미사용"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_voucher_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품권 목록 조회 오류: {e}") from e


# ── 탭1: 상품권 저장 ─────────────────────────────────────────

class VoucherSaveRequest(BaseModel):
    rows:    List[dict]
    h_id:    str
    s_id:    str
    shop_id: str


@router.post("/save")
def post_save_voucher(
    request: Request,
    body: VoucherSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_voucher_rows(conn, body.rows, username, body.h_id, body.s_id, body.shop_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품권 저장 오류: {e}") from e


# ── 탭2: 발행용 상품권 목록 (vcr_st='S') ─────────────────────

@router.get("/serial-master")
def get_serial_master(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_voucher_serial_master(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"발행용 상품권 조회 오류: {e}") from e


# ── 탭2: 시리얼 목록 조회 ────────────────────────────────────

@router.get("/serial-list")
def get_serial_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    vcr_id:  str = Query(..., description="상품권 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_serial_list(conn, h_id, s_id, shop_id, vcr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시리얼 목록 조회 오류: {e}") from e


# ── 탭2: 시리얼 생성 ─────────────────────────────────────────

class SerialGenRequest(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    vcr_id:  str
    count:   int
    pbs_cp:  int


@router.post("/serial-generate")
def post_generate_serials(
    request: Request,
    body: SerialGenRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        generated = generate_serials(
            conn, body.h_id, body.s_id, body.shop_id,
            body.vcr_id, body.count, body.pbs_cp, username,
        )
        return {"generated": generated}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시리얼 생성 오류: {e}") from e


# ── 탭2: 시리얼 반출 ─────────────────────────────────────────

class SerialIssueRequest(BaseModel):
    h_id:       str
    s_id:       str
    shop_id:    str
    vcr_id:     str
    vcrs_nos:   List[str]
    fm_shop_id: str
    avb_day:    int


@router.post("/serial-issue")
def post_issue_serials(
    request: Request,
    body: SerialIssueRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        issued = issue_serials(
            conn, body.h_id, body.s_id, body.shop_id,
            body.vcr_id, body.vcrs_nos,
            body.fm_shop_id, body.avb_day, username,
        )
        return {"issued": issued}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시리얼 반출 오류: {e}") from e


# ── 탭2: 시리얼 반출 취소 ────────────────────────────────────

class SerialCancelRequest(BaseModel):
    h_id:      str
    s_id:      str
    shop_id:   str
    vcr_id:    str
    vcrs_nos:  List[str]


@router.post("/serial-cancel")
def post_cancel_serial(
    request: Request,
    body: SerialCancelRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        cancelled = cancel_serial_issue(
            conn, body.h_id, body.s_id, body.shop_id,
            body.vcr_id, body.vcrs_nos, username,
        )
        return {"cancelled": cancelled}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시리얼 반출 취소 오류: {e}") from e


# ── 탭3: 상품권 분류 목록 조회 ───────────────────────────────

@router.get("/minor-list")
def get_minor_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    live_yn: str = Query("A",   description="A=전체, Y=사용, N=미사용"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품권 분류 조회 오류: {e}") from e


# ── 탭3: 상품권 분류 저장 ────────────────────────────────────

class MinorSaveRequest(BaseModel):
    rows:    List[dict]
    h_id:    str
    s_id:    str
    shop_id: str


@router.post("/minor-save")
def post_save_minor(
    request: Request,
    body: MinorSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_minor_rows(conn, body.rows, username, body.h_id, body.s_id, body.shop_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품권 분류 저장 오류: {e}") from e
