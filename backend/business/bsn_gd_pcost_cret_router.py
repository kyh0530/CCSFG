"""
bsn_gd_pcost_cret_router.py  –  상품 이익률 분석 API  [CCSFG 2026-10-21]
PB 원본: w_bsn_gd_pcost_cret / DB: bsn_gd_pcost_cret_db.py — 조회 + 탭1 버튼 4개([상품원가]·[매출정산]·[선택 상품정산]·[레시피 상품정산], 2026-10-23)
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business.bsn_gd_pcost_cret_db import apply_one, apply_recipe, apply_sales, fetch_tab, save_pcost

router = APIRouter(prefix="/api/bsn-gd-pcost", tags=["상품 이익률 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_list(request: Request, tab: int = Query(1, ge=1, le=3, description="1 상품별 / 2 월별 / 3 요일별"),
             h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(...), to_dt: str = Query(...),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id:   # PB 는 브랜드 검사를 주석 처리했지만 SQL 이 s_id = '' 라 결과가 늘 0건 → 미리 안내
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_tab(conn, tab, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ───────── 탭1 버튼 4개 (2026-10-23) — body 공통 {h_id, s_id, b_id?, shop_id, fm_dt, to_dt, …} ─────────
def _body(request: Request, body: dict, need_shop: bool) -> tuple:
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    s_id = str(body.get("s_id") or "").strip()
    shop_id = str(body.get("shop_id") or "ALL").strip() or "ALL"
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)
    if need_shop and shop_id == "ALL":   # PB 는 '전체'면 바뀌는 매출이 없다(db 모듈 주석) → 미리 안내
        raise HTTPException(status_code=400, detail="매장을 선택하세요. 매출 정산은 매장별로 합니다.")
    fm_dt, to_dt = str(body.get("fm_dt") or ""), str(body.get("to_dt") or "")
    if need_shop and not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if need_shop and fm_dt > to_dt:
        raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    check_session_scope(session, h_id, s_id, shop_id)
    return h_id, s_id, shop_id, fm_dt, to_dt


def _save(fn, *args):
    try:
        return fn(*args)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/pcost/save")
def post_pcost_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[상품원가] body.rows: [{gd_id, goods_gd_nm, gd_pcost}]"""
    h_id, s_id, shop_id, _, _ = _body(request, body, need_shop=False)
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    return _save(save_pcost, conn, h_id, s_id, shop_id, rows)


@router.post("/apply/sales")
def post_apply_sales(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[매출정산] body: + b_id, gdmj_id, gdmr_id"""
    h_id, s_id, shop_id, fm_dt, to_dt = _body(request, body, need_shop=True)
    return _save(apply_sales, conn, h_id, s_id, str(body.get("b_id") or ""), shop_id, fm_dt, to_dt,
                 str(body.get("gdmj_id") or ""), str(body.get("gdmr_id") or ""))


@router.post("/apply/one")
def post_apply_one(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[선택 상품정산] body: + gd_id, gd_pcost"""
    h_id, s_id, shop_id, fm_dt, to_dt = _body(request, body, need_shop=True)
    return _save(apply_one, conn, h_id, s_id, shop_id, fm_dt, to_dt, str(body.get("gd_id") or ""), body.get("gd_pcost"))


@router.post("/apply/recipe")
def post_apply_recipe(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[레시피 상품정산]"""
    h_id, s_id, shop_id, fm_dt, to_dt = _body(request, body, need_shop=True)
    return _save(apply_recipe, conn, h_id, s_id, shop_id, fm_dt, to_dt)
