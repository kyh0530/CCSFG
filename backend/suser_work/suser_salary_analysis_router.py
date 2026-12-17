"""
suser_salary_analysis_router.py  –  인건비 관리 API  [CCSFG 2026-10-27]
PB 원본: w_suser_salary_analysis / DB: suser_salary_analysis_db.py
  GET  /api/suser-salary-analysis/tab?tab=main|day|move|extra|except|salary
  POST /api/suser-salary-analysis/except/save   인건비 제외 직원 저장·삭제 (1단계)
  POST /api/suser-salary-analysis/salary/excel-check  엑셀 사번 확인(조회만) → 이름 (2단계)
  POST /api/suser-salary-analysis/salary/save   인건비 등록 저장 (2단계)
  GET  /api/suser-salary-analysis/extra/shops   추가 비용 내역 — 매장 ID 목록(엑셀 확인·내려받기)
  POST /api/suser-salary-analysis/extra/save    추가 비용 내역 저장·전체 삭제
권한: 로그인 + 계정 범위(common_db.check_session_scope). 인건비 제외 직원·인건비 등록은 본사 공통 자료라 매장 계정은 볼 수만 있음(저장 403).
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from suser_work.suser_salary_analysis_db import excel_names, extra_shops, fetch_tab, save_except, save_extra, save_salary

router = APIRouter(prefix="/api/suser-salary-analysis", tags=["인건비 관리"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")
_YM = re.compile(r"\d{4}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/tab")
def get_tab(request: Request, tab: str = Query(..., description="main·day·move·except·salary"),
            h_id: str = Query(...), s_id: str = Query("", description="브랜드 ID (빈 값=전체, PB)"), b_id: str = Query("ALL", description="지사 ID (ALL=전체)"),
            shop_id: str = Query("ALL"), fm_dt: str = Query("", description="인건비 분석 시작일"),
            to_dt: str = Query(""), ym: str = Query("", description="일별 급여·파견 내역 월(YYYY-MM)"),
            conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if tab not in ("main", "day", "move", "extra", "except", "salary"):
        raise HTTPException(status_code=400, detail="탭 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if tab == "main" and not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if tab in ("day", "move", "extra", "salary") and not _YM.fullmatch(ym or ""):
        raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_tab(conn, tab, h_id, s_id, b_id or "ALL", shop_id or "ALL", fm_dt, to_dt, ym)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


def _hq_scope(session: dict, h_id: str):
    """본사 공통 자료(인건비 제외 직원·인건비 등록) 저장 범위 — 매장 계정은 403"""
    check_session_scope(session, h_id, str(session.get("s_id") or ""), "ALL")


@router.post("/except/save")
def post_except_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows(새 줄·고친 줄), deletes(지울 저장된 사번)}"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    _hq_scope(session, h_id)
    try:
        return save_except(conn, h_id, session.get("username", ""), rows, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/salary/excel-check")
def post_salary_excel_check(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, ids(엑셀 사번 목록)} → {names: {사번: 이름}} — 조회만 (사번이 많아 POST)"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    _hq_scope(session, h_id)
    ids = body.get("ids") or []
    if len(ids) > 5000:
        raise HTTPException(status_code=400, detail="엑셀은 한 번에 5,000줄까지 등록할 수 있습니다.")
    try:
        return {"names": excel_names(conn, h_id, ids)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/salary/save")
def post_salary_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, ym, rows(고친 줄·엑셀 줄)}"""
    session = _session(request)
    h_id, ym = str(body.get("h_id") or "").strip(), str(body.get("ym") or "")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not _YM.fullmatch(ym):
        raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    _hq_scope(session, h_id)
    try:
        return save_salary(conn, h_id, ym, session.get("username", ""), rows)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.get("/extra/shops")
def get_extra_shops(request: Request, h_id: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _hq_scope(_session(request), h_id)
    try:
        return extra_shops(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/extra/save")
def post_extra_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, ym, rows(고친 줄·엑셀 줄), deletes([{s_id, shop_id}])}"""
    session = _session(request)
    h_id, ym = str(body.get("h_id") or "").strip(), str(body.get("ym") or "")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not _YM.fullmatch(ym):
        raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    _hq_scope(session, h_id)
    try:
        return save_extra(conn, h_id, ym, session.get("username", ""), rows, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
