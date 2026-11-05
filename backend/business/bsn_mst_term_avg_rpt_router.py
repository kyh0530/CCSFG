"""
bsn_mst_term_avg_rpt_router.py  –  매장별 실적분석 API  [CCSFG 2026-10-21]
PB 원본: w_bsn_mst_term_avg_rpt / DB: bsn_mst_term_avg_rpt_db.py — 지금은 '매장별 실적보고' 조회만 (인건비·구매비 등록은 §25 S 결과 후)
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business.bsn_mst_term_avg_rpt_db import fetch_info, fetch_report, save_info

router = APIRouter(prefix="/api/bsn-term-avg-rpt", tags=["매장별 실적분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/report")
def get_report(request: Request, h_id: str = Query(...), s_id: str = Query(""), b_id: str = Query(""),
               shop_id: str = Query("ALL"), fm_dt: str = Query(...), to_dt: str = Query(...),
               conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")   # 브랜드·매장 계정이 브랜드를 비우면 403, 본사 계정은 통과
    try:
        return fetch_report(conn, h_id, s_id or "", b_id or "", shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/info")
def get_info(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
             fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="종료일"),
             conn: pyodbc.Connection = Depends(get_db)):
    """[2026-10-23] 탭 '인건비, 구매비 등록' 조회 (d_bs_bsn_info_cret)"""
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_info(conn, h_id, s_id or "", shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/info/save")
def post_info_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows: [...], deletes: [...]} — 저장·삭제 (줄마다 계정 범위 검사)"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 내용이 없습니다.")
    try:
        return save_info(conn, h_id, session.get("username", ""), rows, deletes,
                         lambda h, s, shop: check_session_scope(session, h, s, shop))
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
