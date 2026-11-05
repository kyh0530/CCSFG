"""
customer_pnt_check_router.py  –  고객포인트 검증 API  [CCSFG 2026-11-05]
PB 원본: w_customer_pnt_check / DB: customer_pnt_check_db.py · 고객 찾기는 공용 /api/customer-pick/customers
  GET  /api/customer-pnt-check/detail?h_id=&cs_id=&unmask=   고객 포인트 합계 + 포인트 내역
  POST /api/customer-pnt-check/recompute                    [포인트 검수] 계산 (저장 안 함)
  POST /api/customer-pnt-check/save                         고친 칸 저장
권한: 아이디가 CC·CCSFG 인 주인 계정만 (common_db.is_cc_owner) — 그 외 403. PB 메뉴도 suserid CC 만 열림
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from business.customer_pnt_check_db import fetch, recompute, save
from business.customer_rtv_common import can_unmask, session_of, want_unmask
from common_db import get_db, is_cc_owner

router = APIRouter(prefix="/api/customer-pnt-check", tags=["고객포인트 검증"])


def _owner(request: Request) -> dict:
    session = session_of(request)
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")
    return session


@router.get("/detail")
def get_detail(request: Request, h_id: str = Query(..., description="본사 ID"), cs_id: str = Query(..., description="고객 ID"),
               unmask: str = Query("N"), conn: pyodbc.Connection = Depends(get_db)):
    session = _owner(request)
    if not h_id or not cs_id:
        raise HTTPException(status_code=400, detail="고객을 고르세요.")
    try:
        d = fetch(conn, h_id, cs_id, want_unmask(session, unmask))
        d["can_unmask"] = can_unmask(session)
        return d
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/recompute")
def post_recompute(request: Request, body: dict = Body(...)):
    """body: {rows[화면 순서 내역]} → {rows, cs_add_pnt, cs_avb_pnt}"""
    _owner(request)
    rows, acc, avb = recompute(body.get("rows") or [])
    return {"rows": rows, "cs_add_pnt": acc, "cs_avb_pnt": avb}


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, cs_id, customer{바뀐 칸}, entries[{_line, s_id, shop_id, bsn_dt, cse_no, 바뀐 칸}]}"""
    session = _owner(request)
    h_id, cs_id = str(body.get("h_id") or "").strip(), str(body.get("cs_id") or "").strip()
    if not h_id or not cs_id:
        raise HTTPException(status_code=400, detail="고객을 고르세요.")
    customer, entries = body.get("customer") or {}, body.get("entries") or []
    if not customer and not entries:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    try:
        return save(conn, h_id, session.get("username", ""), cs_id, customer, entries)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
