"""
suser_salary_pb_router.py  –  경영관리 > 인건비 분석 API (PB w_suser_salary_rtv 그대로)  [CCSFG 2026-11-10]
  GET /api/suser-salary-pb/detail   인건비 내역 (브랜드·매장 필수)
  GET /api/suser-salary-pb/all      전체 인건비 (본사 전 매장 → 위쪽 브랜드·매장으로 거름)
DB: suser_salary_pb_db.py · 권한: 로그인 + 계정 범위(common_db.check_session_scope)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from suser_work.suser_salary_pb_db import fetch_all, fetch_detail

router = APIRouter(prefix="/api/suser-salary-pb", tags=["인건비 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _check(request: Request, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if fm_dt[:7] != to_dt[:7]:
        raise HTTPException(status_code=400, detail="시작일과 종료일은 다른 월을 지정할수 없습니다.")   # PB 문구
    if fm_dt > to_dt:
        raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session


@router.get("/detail")
def get_detail(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
               shop_id: str = Query("ALL", description="매장 ID"), fm_dt: str = Query(...), to_dt: str = Query(...),
               conn: pyodbc.Connection = Depends(get_db)):
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")   # PB f_msg(401)
    _check(request, h_id, s_id, shop_id, fm_dt, to_dt)
    try:
        return fetch_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/all")
def get_all(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
            shop_id: str = Query("ALL", description="매장 ID"), fm_dt: str = Query(...), to_dt: str = Query(...),
            conn: pyodbc.Connection = Depends(get_db)):
    # 브랜드·매장 계정은 check_session_scope 가 자기 브랜드·매장 값만 통과시킨다 → 아래 거르기가 곧 계정 범위
    _check(request, h_id, s_id, shop_id, fm_dt, to_dt)
    try:
        return fetch_all(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
