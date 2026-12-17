"""
suw_rtv_pb_router.py  –  근태 조회 3화면 API (전체 근태현황 · 직원별 근태조회 · 기간별 근태조회)  [CCSFG 2026-12-17]
PB 원본: w_suw_rtv_term_all · w_suw_rtv_term · w_suw_rtv_day / DB: suw_rtv_pb_db.py
권한: 로그인 + 계정 범위(check_session_scope). 저장은 근태 관리자(suw_admin_yn, CC 계정 포함)만 — PB 와 같음.
"""

from datetime import date

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from suser_work.suw_cret_router import _session, _suw_admin
from suser_work.suw_rtv_pb_db import fetch_day, fetch_shop_sum, fetch_susers, fetch_term, fetch_term_all, save_day, save_term

router = APIRouter(prefix="/api/suw-rtv", tags=["근태 조회 (PB)"])


def _scope(request: Request, h_id: str, s_id: str, shop_id: str, need_shop: bool) -> dict:
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if need_shop and (not shop_id or shop_id == "ALL"):
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session


def _term(fm_dt: str, to_dt: str):
    try:
        if date.fromisoformat(fm_dt) > date.fromisoformat(to_dt):
            raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    except ValueError:
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)") from None


def _run(what: str, fn, *a):
    try:
        return fn(*a)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"{what} 오류: {e}") from e


@router.get("/term-all")
def get_term_all(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query(""),
                 fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _scope(request, h_id, s_id, shop_id, True)
    _term(fm_dt, to_dt)
    return _run("조회", fetch_term_all, conn, h_id, s_id, shop_id, fm_dt, to_dt)


@router.get("/susers")
def get_susers(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query(""),
               conn: pyodbc.Connection = Depends(get_db)):
    _scope(request, h_id, s_id, shop_id, True)
    return _run("조회", fetch_susers, conn, h_id, s_id, shop_id)


@router.get("/term")
def get_term(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query(""), suser_id: str = Query(...),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    session = _scope(request, h_id, s_id, shop_id, True)
    _term(fm_dt, to_dt)
    if fm_dt[:4] != to_dt[:4]:
        raise HTTPException(status_code=400, detail="다른 해는 조회할 수 없습니다.")   # PB 문구
    d = _run("조회", fetch_term, conn, h_id, s_id, shop_id, suser_id, fm_dt, to_dt, session.get("ccu_st") or "")
    d["can_save"] = _suw_admin(session)
    return d


@router.get("/shop-sum")
def get_shop_sum(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
                 fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _scope(request, h_id, s_id, shop_id, False)
    _term(fm_dt, to_dt)
    if fm_dt[:4] != to_dt[:4]:
        raise HTTPException(status_code=400, detail="다른 해는 조회할 수 없습니다.")
    return _run("조회", fetch_shop_sum, conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)


@router.get("/day")
def get_day(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
            fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    session = _scope(request, h_id, s_id, shop_id, False)
    _term(fm_dt, to_dt)
    d = _run("조회", fetch_day, conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, session.get("ccu_st") or "")
    d["can_save"] = _suw_admin(session)
    return d


def _admin(session: dict):
    if not _suw_admin(session):
        raise HTTPException(status_code=403, detail="근태관리자만 내역 수정이 가능합니다.")   # PB 문구


@router.post("/term/save")
def post_term_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, shop_id, suser_id, rows}"""
    h_id, s_id, shop_id, suser_id = (str(body.get(k) or "").strip() for k in ("h_id", "s_id", "shop_id", "suser_id"))
    session = _scope(request, h_id, s_id, shop_id, True)
    _admin(session)
    if not suser_id or not body.get("rows"):
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    return _run("저장", save_term, conn, h_id, s_id, shop_id, suser_id, body["rows"], session.get("username", ""))


@router.post("/day/save")
def post_day_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rows(줄마다 shop_id)}"""
    h_id, s_id = (str(body.get(k) or "").strip() for k in ("h_id", "s_id"))
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    session = None
    for shop in sorted({str(r.get("shop_id") or "").strip() for r in rows}):
        session = _scope(request, h_id, s_id, shop, True)      # 줄마다 매장이 다를 수 있어 모두 확인
    _admin(session)
    return _run("저장", save_day, conn, h_id, s_id, rows, session.get("username", ""))
