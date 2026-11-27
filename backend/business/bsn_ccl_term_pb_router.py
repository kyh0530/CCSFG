"""
bsn_ccl_term_pb_router.py  -  취소 분석 API (PB 양식)  [CCSFG 2026-11-26]
PB 원본: w_bsn_ccl_term_analysis / DB: bsn_ccl_term_pb_db.py
  GET /api/bsn-ccl-term-pb/list?kind=analysis·goods·bsn_mst·prt
  GET /api/bsn-ccl-term-pb/dtl  : 취소 분석 줄의 상품 (bsn_dt, bsn_no)
  POST /api/bsn-ccl-term-pb/memo : 취소 양식 '취소 상세사유' 저장 (매장 1곳, PB 와 같음)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, pb_shop_st
from business import bsn_ccl_term_pb_db as db

router = APIRouter(prefix="/api/bsn-ccl-term-pb", tags=["취소 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_list(request: Request, kind: str = Query(...), h_id: str = Query(...), s_id: str = Query(...),
             b_id: str = Query(""), shop_id: str = Query("ALL"), fm_dt: str = Query(...), to_dt: str = Query(...),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if kind not in ("analysis", "goods", "bsn_mst", "prt"):
        raise HTTPException(status_code=400, detail="kind 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if kind != "prt" and (not shop_id or shop_id == "ALL" or "," in shop_id):
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")   # PB f_msg 401
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return db.fetch(conn, kind, h_id, s_id, b_id, shop_id or "ALL", fm_dt, to_dt,
                        shop_st=pb_shop_st(conn, session, h_id, s_id, shop_id) if kind == "goods" else "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/dtl")
def get_dtl(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
            bsn_dt: str = Query(...), bsn_no: int = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not shop_id or shop_id == "ALL" or not _DT.fullmatch(bsn_dt or ""):
        raise HTTPException(status_code=400, detail="매장·영업일을 확인하세요.")
    check_session_scope(session, h_id, s_id, shop_id)
    try:
        return db.fetch_dtl(conn, h_id, s_id, shop_id, bsn_dt, bsn_no, shop_st=pb_shop_st(conn, session, h_id, s_id, shop_id))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/memo")
def post_memo(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """취소 양식 '취소 상세사유' 저장 — body: h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no, gd_id, memo"""
    session = _session(request)
    h_id, s_id, shop_id = body.get("h_id") or "", body.get("s_id") or "", body.get("shop_id") or ""
    bsn_dt = str(body.get("bsn_dt") or "")[:10]
    if not h_id or not s_id:
        raise HTTPException(status_code=400, detail="본사·브랜드를 선택하세요.")
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise HTTPException(status_code=400, detail="매장을 선택한 뒤 입력하세요.")   # PB: 브랜드 조회는 입력 안 됨
    if not _DT.fullmatch(bsn_dt):
        raise HTTPException(status_code=400, detail="영업일 형식 오류")
    try:
        bsn_no, bg_no = int(body.get("bsn_no")), int(body.get("bg_no"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="영수증 번호·순번 오류") from None
    check_session_scope(session, h_id, s_id, shop_id)
    try:
        return db.save_cook_memo(conn, session.get("username", ""), h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no,
                                 body.get("gd_id") or "", body.get("memo") or "")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
