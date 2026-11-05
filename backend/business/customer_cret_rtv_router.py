"""
customer_cret_rtv_router.py  –  가입 고객 분석 API
PB 원본: w_customer_cret_rtv / DB: customer_cret_rtv_db.py

개인정보 권한은 webCC 고객관리(master_data/customer_cret_router.py)와 같은 함수를 쓴다:
  - 원본(언마스킹): _can_unmask — CC 계정·전체관리자(A)·본사(H)·파트너(P)·매장관리자·고객관리권한. 그 외는 가린 값만.
  - 매장(S)·업로드(U) 계정: _scope_shop_user 로 자기 매장 고정(파라미터 조작 방지).
  화면 접근 자체는 PB 처럼 제한하지 않는다(PB open 권한 검사 주석 처리) — 대신 가린 값만 보인다.
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_cret_rtv_db import fetch_list, fetch_minor_options, fetch_shop
from business.customer_rtv_common import session_of as _session   # 인증·원본 보기 공통

router = APIRouter(prefix="/api/customer-cret-rtv", tags=["가입 고객 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _check(h_id: str, fm_dt: str, to_dt: str):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")


@router.get("/minor-options")
def get_minor_options(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
                      conn: pyodbc.Connection = Depends(get_db)):
    from master_data.customer_cret_router import _scope_shop_user
    session = _session(request)
    h_id, s_id, shop_id = _scope_shop_user(session, h_id, s_id, shop_id)
    try:
        return fetch_minor_options(conn, h_id, s_id or "", shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 조회 오류: {e}") from e


@router.get("/list")
def get_list(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             csmr_id: str = Query(""), live_yn: str = Query("A", description="A=전체 Y=가입 N=탈퇴"),
             fm_dt: str = Query(...), to_dt: str = Query(...), unmask: str = Query("N", description="원본 Y/N (권한자만)"),
             conn: pyodbc.Connection = Depends(get_db)):
    from master_data.customer_cret_router import _can_unmask, _scope_shop_user
    session = _session(request)
    _check(h_id, fm_dt, to_dt)
    if live_yn not in ("A", "Y", "N"):
        raise HTTPException(status_code=400, detail="가입 구분 오류")
    do_unmask = unmask == "Y"
    if do_unmask and not _can_unmask(session):
        raise HTTPException(status_code=403, detail="고객 원본 조회 권한이 없습니다.")
    h_id, s_id, shop_id = _scope_shop_user(session, h_id, s_id, shop_id)
    try:
        d = fetch_list(conn, h_id, s_id or "", shop_id or "ALL", csmr_id or "", live_yn, fm_dt, to_dt, do_unmask)
        d["can_unmask"] = _can_unmask(session)
        d["unmasked"] = do_unmask
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/shop")
def get_shop(request: Request, h_id: str = Query(...), s_id: str = Query(""),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _session(request)
    _check(h_id, fm_dt, to_dt)
    try:
        return fetch_shop(conn, h_id, s_id or "", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
