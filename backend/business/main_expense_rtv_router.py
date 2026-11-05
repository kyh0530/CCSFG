"""
main_expense_rtv_router.py  –  수도광열비 분석 API  [CCSFG 2026-10-22]
PB 원본: w_main_expense_rtv / DB: main_expense_rtv_db.py — '수도광열비 현황'·'매장별 통합 조회' 조회 + '수도광열비 등록' 조회·저장(2026-10-23)
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business.main_expense_rtv_db import fetch_accounts, fetch_hq, fetch_reg, fetch_year, save_reg

router = APIRouter(prefix="/api/main-expense", tags=["수도광열비 분석"])
_YEAR = re.compile(r"\d{4}")
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/year")
def get_year(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query(..., description="브랜드 ID (필수)"),
             shop_id: str = Query(..., description="매장 ID (필수)"), year: str = Query(..., description="연도 YYYY"),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)
    if not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")    # PB f_msg(401)
    if not _YEAR.fullmatch(year or ""):
        raise HTTPException(status_code=400, detail="연도 형식 오류 (YYYY)")
    check_session_scope(session, h_id, s_id, shop_id)
    try:
        return fetch_year(conn, h_id, s_id, shop_id, year)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/hq")
def get_hq(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
           shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
           fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="종료일"),
           conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if fm_dt > to_dt:
        raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_hq(conn, h_id, s_id or "", shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/reg")
def get_reg(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query(..., description="브랜드 ID (필수)"),
            shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
            fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="종료일"),
            conn: pyodbc.Connection = Depends(get_db)):
    """[2026-10-23] 탭 '수도광열비 등록' 조회"""
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_reg(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/reg/accounts")
def get_reg_accounts(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query("ALL"),
                     conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_accounts(conn, h_id, s_id, shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/reg/save")
def post_reg_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rows: [...], deletes: [...]}"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    s_id = str(body.get("s_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 내용이 없습니다.")
    try:
        return save_reg(conn, h_id, s_id, session.get("username", ""), rows, deletes,
                        lambda h, s, shop: check_session_scope(session, h, s, shop))
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
