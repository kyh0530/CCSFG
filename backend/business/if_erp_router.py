"""
if_erp_router.py  –  ERP 연동 자료 조회 API (UNIERP I/F · DUZON I/F, PB w_if_unierp · w_if_duzon)  [CCSFG 2026-11-16]
  GET /api/if-erp/list?kind=unierp1|unierp2|unierp3|duzon1|duzon2&h_id&s_id&shop_id&fm_dt&to_dt → {dw, args, rows}
  화면 배치는 /api/pbdw/specs (PbGrid). DB: if_erp_db.py
"""
import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business.if_erp_db import DW, fetch

router = APIRouter(prefix="/api/if-erp", tags=["ERP 연동 자료"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_list(
    request: Request,
    kind:    str = Query(...,   description="unierp1 매출현황(결제) · unierp2 근태관리 · unierp3 영업일보 · duzon1 출고현황(헤더) · duzon2 출고현황(디테일)"),
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (비우면 전체 — PB 도 브랜드 검사 없음)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _session(request)
    if kind not in DW:
        raise HTTPException(status_code=400, detail="탭 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="날짜 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch(conn, kind, h_id, s_id or "", shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
