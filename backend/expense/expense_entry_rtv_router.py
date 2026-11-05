"""
expense_entry_rtv_router.py  –  입출금 분석 조회 API  [CCSFG 2026-10-21]
PB 원본: w_expense_entry_day(일자별 분석) · w_expense_entry(계정/일자별 분석) / DB: expense_entry_rtv_db.py
권한: 경상비관리 공용 expense_auth (로그인 + 본사·브랜드·매장 범위)
  GET /api/expense-entry-rtv/list?kind=day|id|day_sum
  GET /api/expense-entry-rtv/suw-day — 일용직 근태조회 (2026-10-26)
  GET /api/expense-entry-rtv/shop?kind=id|day_sum|dtl|amt|bank_shop|bank_day|bank_dtl  — 매장별 입출금 분석 (2026-10-26)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from expense.expense_auth import check_scope, get_session
from expense.expense_entry_rtv_db import DW, SHOP_DW, fetch, fetch_shop, fetch_suw_day

router = APIRouter(prefix="/api/expense-entry-rtv", tags=["입출금 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/list")
def get_list(request: Request,
             kind: str = Query(..., description="day 일자별 분석 세부내역 / id 계정별 / day_sum 일자별 합계"),
             h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query(""),
             fm_dt: str = Query(...), to_dt: str = Query(...),
             epse_dps_yn: str = Query("", description="'' 전체 / Y 입금 / N 출금"),
             live_yn: str = Query("N", description="Y 삭제한 내역까지 / N 사용 중만"),
             conn: pyodbc.Connection = Depends(get_db)):
    session = get_session(request)
    if kind not in DW:
        raise HTTPException(status_code=400, detail="조회 종류 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")     # PB f_msg(401)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_scope(session, h_id, s_id, shop_id)
    try:
        return fetch(conn, kind, h_id, s_id, shop_id, fm_dt, to_dt,
                     epse_dps_yn if epse_dps_yn in ("Y", "N") else "", "Y" if live_yn == "Y" else "N")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/shop")
def get_shop(request: Request,
             kind: str = Query(..., description="id 계정별 / day_sum 일자별 / dtl 매장별 세부 내역 / amt 결제내역 / bank_shop·bank_day·bank_dtl 미등록 통장"),
             h_id: str = Query(...), s_id: str = Query(""), b_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(...), to_dt: str = Query(""),
             epse_dps_yn: str = Query("", description="'' 전체 / Y 입금 / N 출금"),
             live_yn: str = Query("N", description="Y 삭제한 내역까지 / N 사용 중만"),
             cfm_dt: str = Query("", description="결제예정 시작 (탭3·4)"), cfm_to_dt: str = Query("", description="결제예정 끝"),
             conn: pyodbc.Connection = Depends(get_db)):
    """매장별 입출금 분석 — PB 는 본사만 필수"""
    session = get_session(request)
    if kind not in SHOP_DW:
        raise HTTPException(status_code=400, detail="조회 종류 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    for v in (fm_dt, to_dt, cfm_dt, cfm_to_dt):
        if v and not _DT.fullmatch(v):
            raise HTTPException(status_code=400, detail="날짜 형식 오류 (YYYY-MM-DD)")
    if kind == "amt" and not (cfm_dt and cfm_to_dt):
        raise HTTPException(status_code=400, detail="결제예정일을 고르세요.")
    if kind == "amt" and cfm_dt < fm_dt:
        raise HTTPException(status_code=400, detail="결제예정일은 검색 시작일자보다 작을 수 없습니다.")   # PB 문구
    if kind in ("bank_day", "bank_dtl") and not (s_id and shop_id and shop_id != "ALL"):
        raise HTTPException(status_code=400, detail="매장 줄을 먼저 고르세요.")
    check_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_shop(conn, kind, h_id, s_id or "", b_id or "", shop_id or "ALL", fm_dt, to_dt or fm_dt,
                          epse_dps_yn if epse_dps_yn in ("Y", "N") else "", "Y" if live_yn == "Y" else "N",
                          cfm_dt or None, cfm_to_dt or None)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/suw-day")
def get_suw_day(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
                fm_dt: str = Query(...), to_dt: str = Query(...),
                live_yn: str = Query("Y", pattern="^(Y|N|A)$", description="Y 정상 / N 취소 / A 전체"),
                conn: pyodbc.Connection = Depends(get_db)):
    """일용직 근태조회 — PB 는 본사·브랜드 필수"""
    session = get_session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_suw_day(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
