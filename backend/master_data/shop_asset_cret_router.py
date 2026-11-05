"""
shop_asset_cret_router.py  –  매장 자산 등록 API  [CCSFG 2026-10-29]
PB 원본: w_shop_asset_cret / DB: shop_asset_cret_db.py
  GET  /api/shop-asset/shops?h_id=&s_id=&b_id=&shop_id=   왼쪽 매장 고르기
  GET  /api/shop-asset/list?h_id=                         본사 매장 자산 (화면이 고른 매장으로 거름)
  GET  /api/shop-asset/base?h_id=                         기본자산 (COMMON 'ASSET')
  POST /api/shop-asset/save                               매장 자산 신규·수정·삭제
  POST /api/shop-asset/base/save                          기본자산 신규·수정·삭제
권한: 로그인 + 계정 범위(check_session_scope — 매장 계정은 자기 매장만).
      PB: 매장 자산 삭제·기본자산 저장(신규·수정·삭제)은 관리자·대리점·본사 계정(A·P·H, CC 포함) 또는 매장관리자(shop_admin_yn)만
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from master_data.shop_asset_cret_db import fetch_assets, fetch_base, fetch_shops, save_assets, save_base

router = APIRouter(prefix="/api/shop-asset", tags=["매장 자산 등록"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _admin(session) -> bool:
    return is_cc_user(session) or str(session.get("ccu_st") or "") in ("A", "P", "H") or str(session.get("shop_admin_yn") or "N").upper() == "Y"


def _need_h(h_id):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")


def _own_shop(session) -> str:
    """매장 계정이면 자기 매장 (자산 목록·저장을 그 매장으로 한정)"""
    return str(session.get("shop_id") or "") if str(session.get("ccu_st") or "") in ("S", "U") else ""


@router.get("/shops")
def get_shops(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
              b_id: str = Query("", description="지사 ID"), shop_id: str = Query("ALL", description="매장 ID"),
              conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need_h(h_id)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_shops(conn, h_id, s_id, b_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need_h(h_id)
    check_session_scope(session, h_id, str(session.get("s_id") or ""), str(session.get("shop_id") or "ALL") if _own_shop(session) else "ALL")
    try:
        d = fetch_assets(conn, h_id)
        own = _own_shop(session)
        if own:   # 매장 계정은 자기 매장 자산만
            d["rows"] = [r for r in d["rows"] if str(r.get("shop_id") or "").strip() == own]
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/base")
def get_base(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need_h(h_id)
    check_session_scope(session, h_id, str(session.get("s_id") or ""), str(session.get("shop_id") or "ALL") if _own_shop(session) else "ALL")
    try:
        return fetch_base(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows, deletes[{s_id, shop_id, sat_id}]}"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    _need_h(h_id)
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    if deletes and not _admin(session):
        raise HTTPException(status_code=403, detail="권한이 없습니다.")   # PB 문구
    for x in list(rows) + list(deletes):
        check_session_scope(session, h_id, str(x.get("s_id") or ""), str(x.get("shop_id") or "ALL"))
    try:
        return save_assets(conn, h_id, session.get("username", ""), rows, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/base/save")
def post_base_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows, deletes[cmn_id]} — 본사 공통 자료"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    _need_h(h_id)
    if not _admin(session):
        raise HTTPException(status_code=403, detail="권한이 없습니다.")   # PB 문구
    check_session_scope(session, h_id, str(session.get("s_id") or ""), "ALL")
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    try:
        return save_base(conn, h_id, session.get("username", ""), rows, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
