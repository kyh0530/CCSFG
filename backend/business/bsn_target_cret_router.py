"""
bsn_target_cret_router.py  –  영업 목표 분석 API  [CCSFG 2026-10-22]
PB 원본: w_bsn_target_cret / DB: bsn_target_cret_db.py — '목표 조회'·'소모품 분석' 조회 + '목표 등록' 조회·저장(2026-10-23, 입출금 관리자만)
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_epse_admin
from business.bsn_target_cret_db import KIND_DW, REPAIR_DW, fetch_reg, fetch_reg_shops, fetch_repair, fetch_target, save_reg

router = APIRouter(prefix="/api/bsn-target", tags=["영업 목표 분석"])
_YEAR = re.compile(r"\d{4}")
_MM = re.compile(r"0[1-9]|1[0-2]")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/target")
def get_target(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
               shop_id: str = Query(..., description="매장 ID (필수)"), year: str = Query(..., description="연도 YYYY"),
               kind: str = Query("bsn", description="bsn 매출 · res 자재 · emp 인건비 · exp 소모품"),
               conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")    # PB f_msg(401)
    if not _YEAR.fullmatch(year or ""):
        raise HTTPException(status_code=400, detail="연도 형식 오류 (YYYY)")
    if kind not in KIND_DW:
        raise HTTPException(status_code=400, detail="구분 값 오류")
    check_session_scope(session, h_id, s_id or "", shop_id)
    try:
        return fetch_target(conn, h_id, s_id or "", shop_id, year, kind)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/repair")
def get_repair(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
               shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), year: str = Query(..., description="연도 YYYY"),
               mm: str = Query(..., description="월 MM"), kind: str = Query("sum", description="sum 누적금액 · prev 전월대비"),
               conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not _YEAR.fullmatch(year or "") or not _MM.fullmatch(mm or ""):
        raise HTTPException(status_code=400, detail="연도·월 형식 오류 (YYYY, MM)")
    if kind not in REPAIR_DW:
        raise HTTPException(status_code=400, detail="구분 값 오류")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_repair(conn, h_id, s_id or "", shop_id or "ALL", year, mm, kind)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


def _require_epse(session: dict) -> None:
    if not is_epse_admin(session):   # PB open: sct.epse_admin_yn <> 'Y' 이면 '목표 등록' 탭을 막음
        raise HTTPException(status_code=403, detail="입출금 관리자만 목표를 등록할 수 있습니다.")


@router.get("/reg")
def get_reg(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
            shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), year: str = Query(..., description="연도 YYYY"),
            conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _require_epse(session)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not _YEAR.fullmatch(year or ""):
        raise HTTPException(status_code=400, detail="연도 형식 오류 (YYYY)")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_reg(conn, h_id, s_id or "", shop_id or "ALL", year)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/reg/shops")
def get_reg_shops(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
                  shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _require_epse(session)
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_reg_shops(conn, h_id, s_id or "", shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/reg/save")
def post_reg_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows: [{s_id?, shop_id, bt_no, _new, 칸…}], deletes: [{s_id, shop_id, bt_no}]}"""
    session = _session(request)
    _require_epse(session)
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 내용이 없습니다.")
    try:
        return save_reg(conn, h_id, session.get("username", ""), rows, deletes,
                        lambda h, s, shop: check_session_scope(session, h, s, shop))
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
