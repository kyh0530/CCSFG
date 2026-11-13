"""
suws_pb_router.py  –  근태관리 > 근태 기초정보 등록 API (PB w_suws_cret 그대로)  [CCSFG 2026-11-10]
  GET  /api/suws-pb/tab?tab=skd|env|store|attb|extra   조회
  GET  /api/suws-pb/store/missing                      매장 등록 [신규] — 아직 휴무 유형이 없는 매장
  POST /api/suws-pb/save    {tab, h_id, attb, rows}    새 줄(_new)·고친 줄
  POST /api/suws-pb/delete  {tab, h_id, attb, row}     저장된 줄 지우기 (휴무 조견표·근태 부가정보만)
DB: suws_pb_db.py · 권한: 로그인 + 계정 범위. 휴무 조견표·근태/인건비 부가정보 탭은 관리자 A·대리점 P·근태 관리자만(PB open)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from suser_work.suws_pb_db import ADMIN_TABS, ATTB, DW, delete, fetch_missing_shops, fetch_tab, save

router = APIRouter(prefix="/api/suws-pb", tags=["근태 기초정보 등록"])


def _session(request: Request, tab: str, h_id: str, s_id: str, shop_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if tab not in DW:
        raise HTTPException(status_code=400, detail="탭 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    if tab in ADMIN_TABS and not (is_cc_user(session) or str(session.get("ccu_st") or "") in ("A", "P")
                                  or str(session.get("suw_admin_yn") or "N").upper() == "Y"):
        raise HTTPException(status_code=403, detail="권한이 없어 해당 기능을 사용할 수 없습니다. 관리자에게 문의해 주세요.")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session


def _attb(tab: str, attb: str) -> str:
    if tab == "extra":
        return "EXTRA_SALARY"   # PB rb_8 '기타 인건비' (코드 extra_salary 하드코딩)
    if tab == "attb":
        if attb not in ATTB:
            raise HTTPException(status_code=400, detail="부가정보 종류 값 오류")
        return attb
    return ""


@router.get("/tab")
def get_tab(request: Request, tab: str = Query(..., description="skd 일정 · env 조견표 · store 매장 휴무 · attb 근태 부가정보 · extra 인건비 부가정보"),
            h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
            shop_id: str = Query("ALL", description="매장 ID"), live: str = Query("N", description="전체조회 Y/N"),
            attb: str = Query("SUSER_STYLE", description="부가정보 종류"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, tab, h_id, s_id, shop_id)
    if tab == "skd" and not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    try:
        return fetch_tab(conn, tab, h_id, s_id, shop_id or "ALL", "Y" if live == "Y" else "N", _attb(tab, attb))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/store/missing")
def get_missing(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
                conn: pyodbc.Connection = Depends(get_db)):
    _session(request, "store", h_id, s_id, shop_id)
    try:
        return {"rows": fetch_missing_shops(conn, h_id, s_id, shop_id or "ALL")}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    tab, h_id = str(body.get("tab") or ""), str(body.get("h_id") or "")
    rows = list(body.get("rows") or [])
    # 줄마다 그 줄의 브랜드·매장이 계정 범위인지 (본사 공통 탭은 'ALL')
    session = _session(request, tab, h_id, str(body.get("s_id") or ""), str(body.get("shop_id") or "ALL"))
    for r in rows:
        if tab in ("skd", "store"):
            check_session_scope(session, h_id, str(r.get("s_id") or ""), str(r.get("shop_id") or "ALL"))
    try:
        return save(conn, tab, h_id, rows, session.get("username", ""), _attb(tab, str(body.get("attb") or "")))
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/delete")
def post_delete(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    tab, h_id = str(body.get("tab") or ""), str(body.get("h_id") or "")
    row = dict(body.get("row") or {})
    session = _session(request, tab, h_id, str(body.get("s_id") or ""), str(body.get("shop_id") or "ALL"))
    if tab == "store":
        check_session_scope(session, h_id, str(row.get("s_id") or ""), str(row.get("shop_id") or "ALL"))
    try:
        return delete(conn, tab, h_id, row, _attb(tab, str(body.get("attb") or "")))
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
