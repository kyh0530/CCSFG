"""
etax_cret_router.py  –  전자계산서 관리 API (PB w_etax_cret, 1차 #43)  [CCSFG 2026-11-16]
  GET  /api/etax-cret/list?h_id&month=YYYY-MM          → 그달 계산서 (d_etax_excel_cret)
  POST /api/etax-cret/settle      {h_id, month, rows}   → 매칭정산 결과 (저장 안 함)
  POST /api/etax-cret/match-save  {h_id, month, rows, dept}
  POST /api/etax-cret/excel       {h_id, month, rows}   → 엑셀 반영한 표 (저장 안 함)   ┐ 입출금 관리자만
  POST /api/etax-cret/reg-save    {h_id, month, rows}                                  │ (PB open: epse_admin_yn)
  POST /api/etax-cret/reg-delete  {h_id, etax_no, live_yn}                              ┘
본사 단위 자료(계산서는 매장 'ALL') → 본사가 같아야 하고 매장 계정(S·U)은 열 수 없다 (check_session_scope, 매장 'ALL')
DB: etax_cret_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from business.etax_cret_db import delete_reg, excel_apply, fetch_list, save_match, save_reg, settle
from common_db import check_session_scope, get_db, is_epse_admin

router = APIRouter(prefix="/api/etax-cret", tags=["전자계산서 관리"])
_MON = re.compile(r"\d{4}-(0[1-9]|1[0-2])")


def _session(request: Request, h_id: str, month: str = None) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if month is not None and not _MON.fullmatch(month):
        raise HTTPException(status_code=400, detail="작성일자(월) 형식 오류 (YYYY-MM)")
    check_session_scope(session, h_id, (session.get("s_id") or "").strip(), "ALL")
    return session


def _admin(request: Request, h_id: str, month: str = None) -> dict:
    session = _session(request, h_id, month)
    if not is_epse_admin(session):
        raise HTTPException(status_code=403, detail="계산서 등록은 입출금 관리자만 사용할 수 있습니다.")
    return session


def _run(fn, what: str):
    try:
        return fn()
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"{what} 오류: {e}") from e


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), month: str = Query(..., description="작성일자(월) YYYY-MM"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, month)
    return _run(lambda: fetch_list(conn, h_id, month), "조회")


@router.post("/settle")
def post_settle(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    h_id, month = str(body.get("h_id") or ""), str(body.get("month") or "")
    _session(request, h_id, month)
    return _run(lambda: settle(conn, h_id, month, list(body.get("rows") or [])), "매칭정산")


@router.post("/match-save")
def post_match_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    h_id, month = str(body.get("h_id") or ""), str(body.get("month") or "")
    session = _session(request, h_id, month)
    return _run(lambda: save_match(conn, h_id, month, list(body.get("rows") or []), list(body.get("dept") or []),
                                   session.get("username", "")), "저장")


@router.post("/excel")
def post_excel(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    h_id, month = str(body.get("h_id") or ""), str(body.get("month") or "")
    _admin(request, h_id, month)
    return _run(lambda: excel_apply(conn, h_id, month, list(body.get("rows") or [])), "엑셀등록")


@router.post("/reg-save")
def post_reg_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    h_id, month = str(body.get("h_id") or ""), str(body.get("month") or "")
    session = _admin(request, h_id, month)
    return _run(lambda: save_reg(conn, h_id, month, list(body.get("rows") or []), session.get("username", "")), "저장")


@router.post("/reg-delete")
def post_reg_delete(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    h_id = str(body.get("h_id") or "")
    session = _admin(request, h_id)
    try:
        etax_no = int(body.get("etax_no"))
    except (TypeError, ValueError) as e:
        raise HTTPException(status_code=400, detail="선택된 항목이 없습니다.") from e
    return _run(lambda: delete_reg(conn, h_id, etax_no, str(body.get("live_yn") or "Y"), session.get("username", "")), "삭제")
