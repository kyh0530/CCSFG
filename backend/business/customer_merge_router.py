"""
customer_merge_router.py  –  고객통합 API  [CCSFG 2026-11-05]
PB 원본: w_customer_merge_cret / DB: customer_merge_db.py
  GET  /api/customer-merge/preview?h_id=&by_name=&unmask=   통합신청 고객 묶음 + 통합 뒤 값 (저장 안 함)
  POST /api/customer-merge/execute                          고른 묶음 통합 (서버가 DB 값으로 다시 계산)
권한: 아이디가 CC·CCSFG 인 주인 계정만 (common_db.is_cc_owner) — 그 외 403
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from business.customer_merge_db import execute, preview
from business.customer_rtv_common import can_unmask, session_of, want_unmask
from common_db import get_db, is_cc_owner

router = APIRouter(prefix="/api/customer-merge", tags=["고객통합"])


def _owner(request: Request) -> dict:
    session = session_of(request)
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")
    return session


@router.get("/preview")
def get_preview(request: Request, h_id: str = Query(..., description="본사 ID"), by_name: bool = Query(False, description="이름 같고 전번 같은"),
                unmask: str = Query("N"), conn: pyodbc.Connection = Depends(get_db)):
    session = _owner(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    try:
        d = preview(conn, h_id, by_name, want_unmask(session, unmask))
        d["can_unmask"] = can_unmask(session)
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/execute")
def post_execute(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, by_name, masters[기준 고객 ID]}"""
    session = _owner(request)
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    try:
        return execute(conn, h_id, session.get("username", ""), bool(body.get("by_name")), body.get("masters") or [])
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"통합 오류: {e}") from e
