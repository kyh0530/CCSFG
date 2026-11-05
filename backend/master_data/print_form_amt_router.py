"""
print_form_amt_router.py  –  영수증 금액 이벤트(매장) API  [CCSFG 2026-11-05]
PB 원본: w_print_form_amt_cret / DB: print_form_amt_db.py
  GET  /api/print-form-amt/list?h_id=&s_id=&b_id=&shop_id=   금액 이벤트 문구('BF') + 위쪽 사용·기간·결제 금액(B2/-435) + 왼쪽 매장(등록 체크)
  POST /api/print-form-amt/save                              문구·위쪽 저장 (+ 매장 '전체'면 체크한 매장에 분배)
권한: 로그인 + 계정 범위(common_db.check_session_scope — 매장 '전체'(본사 등록·분배)는 매장 계정 403). PB 는 권한 검사 없음
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from master_data.print_form_amt_db import fetch, save

router = APIRouter(prefix="/api/print-form-amt", tags=["영수증 금액 이벤트(매장)"])


def _session(request: Request, h_id: str, s_id: str, shop_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403) — 브랜드는 PB 에서 필수 아님
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    return session


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             b_id: str = Query("", description="지사 ID"), shop_id: str = Query("ALL", description="매장 ID (ALL = 본사 등록·매장 분배)"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, shop_id)
    if shop_id and shop_id != "ALL" and not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        return fetch(conn, h_id, s_id, b_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, shop_id, rows, deletes[prtf_no], header{live_yn, prtf_fm_dt, prtf_to_dt, info}, shops[{s_id, shop_id, use_yn}]}"""
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    shop_id = str(body.get("shop_id") or "ALL").strip() or "ALL"
    session = _session(request, h_id, s_id, shop_id)
    if shop_id != "ALL" and not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    shops = body.get("shops") or []
    for sh in shops:
        check_session_scope(session, h_id, str(sh.get("s_id") or ""), str(sh.get("shop_id") or "ALL"))
    try:
        return save(conn, h_id, s_id, shop_id, session.get("username", ""), body.get("rows") or [], body.get("deletes") or [],
                    body.get("header") or {}, shops)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
