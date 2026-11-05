"""
giftset_stock_cret_router.py  –  선물세트 재고관리 API  [CCSFG 2026-10-28]
PB 원본: w_hq_goods_bom_giftset_cret / DB: giftset_stock_cret_db.py
  GET  /api/giftset-cret/list?h_id=                 선물세트 + 연결된 대표 품목
  GET  /api/giftset-cret/goods?h_id=&s_id=&live=    상품 찾기 팝업 (브랜드 필수)
  POST /api/giftset-cret/save                       선물세트 신규·수정·삭제 + 대표 품목 연결·해제
권한: 로그인 + 계정 범위(common_db.check_session_scope). 본사 공통 자료라 매장 계정은 볼 수만 있음(저장 403)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from stock.giftset_stock_cret_db import fetch, save, search_goods

router = APIRouter(prefix="/api/giftset-cret", tags=["선물세트 재고관리"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _need_h(h_id: str):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need_h(h_id)
    check_session_scope(session, h_id, str(session.get("s_id") or ""), str(session.get("shop_id") or "ALL"))
    try:
        return fetch(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/goods")
def get_goods(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (필수)"),
              live: str = Query("Y", description="Y 사용 · N 중지 · A 전체"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need_h(h_id)
    if not s_id or s_id == "ALL":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    check_session_scope(session, h_id, s_id, str(session.get("shop_id") or "ALL"))
    try:
        return search_goods(conn, h_id, s_id, live if live in ("Y", "N") else "A")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, sets(새 줄·고친 줄), deletes(지울 선물세트 ID), links(대표 품목 연결·해제)}"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    _need_h(h_id)
    sets, deletes, links = body.get("sets") or [], body.get("deletes") or [], body.get("links") or []
    if not (sets or deletes or links):
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    check_session_scope(session, h_id, str(session.get("s_id") or ""), "ALL")   # 본사 공통 — 매장 계정은 403
    try:
        return save(conn, h_id, session.get("username", ""), sets, deletes, links)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
