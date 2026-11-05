"""
shop_bankbook_rtv_router.py  –  통장거래 현황 API  [CCSFG 2026-10-22]
PB 원본: w_shop_bankbook_rtv / DB: shop_bankbook_rtv_db.py — '통장 거래 내역'·'계좌별 잔액 내역' 조회
  + 저장(2026-10-23): 통장 거래 내역 수정 · 매장별 통장 등록 · [거래내역 계정분류] 팝업(계정 매칭·계정 분류)
권한: common_db.check_session_scope (매장 계정은 자기 매장만) / 계좌별 잔액 내역은 입출금 관리자만(common_db.is_epse_admin, PB ue_security)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_epse_admin
from business.shop_bankbook_rtv_db import (fetch_book, fetch_list, fetch_match, fetch_minor, fetch_minor_list, fetch_sum,
                                            save_book, save_list, save_match, save_minor)

router = APIRouter(prefix="/api/shop-bankbook", tags=["통장거래 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _check(session: dict, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> None:
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if fm_dt > to_dt:
        raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             b_id: str = Query("", description="지사 ID"), shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
             fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="종료일"),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _check(session, h_id, s_id, shop_id, fm_dt, to_dt)
    try:
        return fetch_list(conn, h_id, s_id or "", b_id or "", shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/sum")
def get_sum(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
            b_id: str = Query("", description="지사 ID"), shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
            fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="종료일"),
            conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not is_epse_admin(session):
        raise HTTPException(status_code=403, detail="입출금 관리자만 볼 수 있습니다.")
    _check(session, h_id, s_id, shop_id, fm_dt, to_dt)
    try:
        return fetch_sum(conn, h_id, s_id or "", b_id or "", shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ───────── 저장 (2026-10-23) — 모두 입출금 관리자만 (PB ue_save·ue_security: sct.epse_admin_yn) ─────────
def _admin(request: Request) -> dict:
    session = _session(request)
    if not is_epse_admin(session):
        raise HTTPException(status_code=403, detail="저장 권한이 없습니다. 관리자에게 문의하시기 바랍니다.")   # PB f_msg(201) 문구
    return session


def _save(fn, *args):
    try:
        return fn(*args)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


def _body_h(body: dict) -> tuple:
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    return h_id, rows


@router.post("/list/save")
def post_list_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """탭 '통장 거래 내역' — body: {h_id, rows}"""
    session = _admin(request)
    h_id, rows = _body_h(body)
    return _save(save_list, conn, h_id, session.get("username", ""), rows,
                 lambda h, s, shop: check_session_scope(session, h, s, shop))


@router.get("/book")
def get_book(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             b_id: str = Query("", description="지사 ID"), shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
             conn: pyodbc.Connection = Depends(get_db)):
    """탭 '매장별 통장 등록' 조회 — PB ue_security: 입출금 관리자에게만 보이는 탭"""
    session = _session(request)
    if not is_epse_admin(session):
        raise HTTPException(status_code=403, detail="입출금 관리자만 볼 수 있습니다.")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_book(conn, h_id, s_id or "", b_id or "", shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/book/save")
def post_book_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    session = _admin(request)
    h_id, rows = _body_h(body)
    return _save(save_book, conn, h_id, session.get("username", ""), rows,
                 lambda h, s, shop: check_session_scope(session, h, s, shop))


# [거래내역 계정분류] 팝업 — 본사 공통 기준 표. PB 팝업에는 권한 검사가 없지만 본사 전체에 쓰이는 표라 입출금 관리자만 저장(웹 보강).
def _popup_h(request: Request, h_id: str) -> dict:
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, "", "ALL")
    return session


@router.get("/match")
def get_match(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _popup_h(request, h_id)
    try:
        return fetch_match(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/minor")
def get_minor(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _popup_h(request, h_id)
    try:
        return fetch_minor(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/minor/list")
def get_minor_list(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _popup_h(request, h_id)
    try:
        return fetch_minor_list(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/match/save")
def post_match_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    session = _admin(request)
    h_id, rows = _body_h(body)
    _popup_h(request, h_id)
    return _save(save_match, conn, h_id, session.get("username", ""), rows)


@router.post("/minor/save")
def post_minor_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    session = _admin(request)
    h_id, rows = _body_h(body)
    _popup_h(request, h_id)
    return _save(save_minor, conn, h_id, session.get("username", ""), rows)
