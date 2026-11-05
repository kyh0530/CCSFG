"""
bsn_close_router.py  –  등록 마감 관리 API  [CCSFG 2026-11-05]
PB 원본: w_bsn_close / DB: bsn_close_db.py (근태 마감 관리와 공용, kind 'bsn') · bsn_close_sode_db.py (발주 미수 마감관리 탭)
  GET  /api/bsn-close/day?h_id=&s_id=&shop_id=&day=          매장별 마감 관리
  POST /api/bsn-close/day/save
  GET  /api/bsn-close/month?h_id=&s_id=&shop_id=&ym=          월별 마감 현황
  POST /api/bsn-close/month/save
  GET  /api/bsn-close/sode?h_id=&s_id=&trd_id=&ym=            발주 미수 마감관리 (본사 정산 줄 + 업체 목록)
  GET  /api/bsn-close/sode/compute?h_id=&trd_id=&ym=&crg_dt=  [마감] 계산 (저장 안 함)
  POST /api/bsn-close/sode/save                               저장·삭제
권한: PB open — 관리자·대리점·본사 계정(A·P·H, CC 포함)만 '사용 권한이 없습니다.' + 계정 범위(check_session_scope)
PB [수동 전송](w_shop_trans — 신화 ERP 전송 SP)은 ERP 연동(백로그 #45·#46)과 함께 보류
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from business import bsn_close_sode_db as sode
from business.bsn_close_db import fetch_day, fetch_month, save_day, save_month
from common_db import check_session_scope, get_db, is_cc_user

router = APIRouter(prefix="/api/bsn-close", tags=["등록 마감 관리"])
K = "bsn"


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


def _run(fn, label="조회"):
    try:
        return fn()
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"{label} 오류: {e}") from e


@router.get("/day")
def get_day(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
            shop_id: str = Query("ALL", description="매장 ID"), day: str = Query(..., description="마감일자 YYYY-MM-DD"),
            conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, shop_id)
    return _run(lambda: fetch_day(conn, K, h_id, s_id, shop_id, _day(day)))


@router.post("/day/save")
def post_day(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, day, rows[{_line, _new, s_id, shop_id, st}]}"""
    h_id = str(body.get("h_id") or "").strip()
    session = _session(request, h_id)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    for r in rows:
        check_session_scope(session, h_id, str(r.get("s_id") or ""), str(r.get("shop_id") or "ALL"))
    return _run(lambda: save_day(conn, K, h_id, session.get("username", ""), _day(str(body.get("day") or "")), rows), "저장")


@router.get("/month")
def get_month(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
              shop_id: str = Query("ALL", description="매장 ID"), ym: str = Query(..., description="월 YYYY-MM"),
              conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, shop_id)
    return _run(lambda: fetch_month(conn, K, h_id, s_id, shop_id, _ym(ym)))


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
    return _run(lambda: save_month(conn, K, h_id, session.get("username", ""), _ym(str(body.get("ym") or "")), changes), "저장")


@router.get("/sode")
def get_sode(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (업체 목록)"),
             trd_id: str = Query("", description="업체 ID (비우면 전체)"), ym: str = Query(..., description="집계년월 YYYY-MM"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, "ALL")
    return _run(lambda: sode.fetch(conn, h_id, s_id, trd_id, _ym(ym).replace("-", "")))


@router.get("/sode/compute")
def get_sode_compute(request: Request, h_id: str = Query(..., description="본사 ID"), trd_id: str = Query("", description="업체 ID"),
                     ym: str = Query(..., description="집계년월 YYYY-MM"), crg_dt: str = Query("", description="결제일 (PB sle_5)"),
                     conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, "", "ALL")
    return _run(lambda: {"rows": sode.compute(conn, h_id, trd_id, _ym(ym).replace("-", ""), crg_dt.strip())})


@router.post("/sode/save")
def post_sode(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, ym, rows[{_line, _new, trd_id, sode_amt, so_real_amt, sode_st, memo, live_yn}], deletes[trd_id]}"""
    h_id = str(body.get("h_id") or "").strip()
    session = _session(request, h_id, "", "ALL")
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    return _run(lambda: sode.save(conn, h_id, session.get("username", ""), _ym(str(body.get("ym") or "")).replace("-", ""), rows, deletes), "저장")
