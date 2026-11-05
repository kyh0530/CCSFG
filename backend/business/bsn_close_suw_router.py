"""
bsn_close_suw_router.py  –  근태 마감 관리 API  [CCSFG 2026-11-05]
PB 원본: w_bsn_close_suw / DB: bsn_close_db.py (등록 마감 관리와 공용, kind 'suw')
  GET  /api/bsn-close-suw/day?h_id=&s_id=&shop_id=&day=        매장별 마감 관리
  POST /api/bsn-close-suw/day/save                              새 줄·고친 줄
  GET  /api/bsn-close-suw/month?h_id=&s_id=&shop_id=&ym=        월별 마감 현황
  POST /api/bsn-close-suw/month/save                            바꾼 칸
권한: PB open — 관리자·대리점·본사 계정(A·P·H, CC 포함)만 '사용 권한이 없습니다.' + 계정 범위(check_session_scope)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from business.bsn_close_db import fetch_day, fetch_month, save_day, save_month
from common_db import check_session_scope, get_db, is_cc_user

router = APIRouter(prefix="/api/bsn-close-suw", tags=["근태 마감 관리"])


def _session(request: Request, h_id: str, s_id: str = "", shop_id: str = "ALL") -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not (is_cc_user(session) or str(session.get("ccu_st") or "") in ("A", "P", "H")):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")   # PB open 문구
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    return session


def _day(v: str) -> str:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v or ""):
        raise HTTPException(status_code=400, detail="날짜를 확인하세요.")
    return v


def _ym(v: str) -> str:
    if not re.fullmatch(r"\d{4}-\d{2}", v or ""):
        raise HTTPException(status_code=400, detail="월을 확인하세요.")
    return v


@router.get("/day")
def get_day(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
            shop_id: str = Query("ALL", description="매장 ID"), day: str = Query(..., description="마감일자 YYYY-MM-DD"),
            conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, shop_id)
    try:
        return fetch_day(conn, "suw", h_id, s_id, shop_id, _day(day))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/day/save")
def post_day(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, day, rows[{_line, _new, s_id, shop_id, st, memo}]}"""
    h_id = str(body.get("h_id") or "").strip()
    session = _session(request, h_id)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    for r in rows:
        check_session_scope(session, h_id, str(r.get("s_id") or ""), str(r.get("shop_id") or "ALL"))
    try:
        return save_day(conn, "suw", h_id, session.get("username", ""), _day(str(body.get("day") or "")), rows)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.get("/month")
def get_month(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
              shop_id: str = Query("ALL", description="매장 ID"), ym: str = Query(..., description="월 YYYY-MM"),
              conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, shop_id)
    try:
        return fetch_month(conn, "suw", h_id, s_id, shop_id, _ym(ym))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/month/save")
def post_month(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, ym, changes[{s_id, shop_id, day, value}]}"""
    h_id = str(body.get("h_id") or "").strip()
    session = _session(request, h_id)
    changes = body.get("changes") or []
    if not changes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    for c in changes:
        check_session_scope(session, h_id, str(c.get("s_id") or ""), str(c.get("shop_id") or "ALL"))
    try:
        return save_month(conn, "suw", h_id, session.get("username", ""), _ym(str(body.get("ym") or "")), changes)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
