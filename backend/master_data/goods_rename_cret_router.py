"""
goods_rename_cret_router.py  –  상품명칭 등록 API  [CCSFG 2026-10-28]
PB 원본: w_goods_rename_cret / DB: goods_rename_cret_db.py
  GET  /api/goods-rename/list?h_id=&s_id=&shop_id=&b_id=&shop_all=&goods_live=
  GET  /api/goods-rename/shops?h_id=        매장ID 다운 (PB cb_4)
  POST /api/goods-rename/save               대표상품명·그룹상품명·분류1~4 저장
권한: 로그인 + 계정 범위(common_db.check_session_scope) — 매장 계정은 자기 매장만
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from master_data.goods_rename_cret_db import fetch, fetch_shops, save

router = APIRouter(prefix="/api/goods-rename", tags=["상품명칭 등록"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _need(h_id: str, s_id: str):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id or s_id == "ALL":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (필수)"),
             shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), b_id: str = Query("", description="지사 ID"),
             shop_all: bool = Query(False, description="매장전체조회 — 사용 안 하는 매장 포함 (PB cbx_live)"),
             goods_live: str = Query("A", description="상품 Y 사용 · N 중지 · A 전체"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need(h_id, s_id)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch(conn, h_id, s_id, shop_id, b_id, shop_all, goods_live)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/shops")
def get_shops(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, str(session.get("s_id") or ""), "ALL")   # 본사 전체 매장 목록 — 매장 계정 403
    try:
        return fetch_shops(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rows(고친 줄)} — 매장 계정은 자기 매장 상품만"""
    session = _session(request)
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    _need(h_id, s_id)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    for shop in {str(r.get("shop_id") or "").strip() for r in rows}:
        check_session_scope(session, h_id, s_id, shop or "ALL")
    try:
        return save(conn, h_id, s_id, session.get("username", ""), rows)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
