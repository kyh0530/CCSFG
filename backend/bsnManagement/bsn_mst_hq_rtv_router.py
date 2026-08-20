"""
bsn_mst_hq_rtv_router.py  –  실시간 매장별 조회 API 라우터
- 탭1: 매장별 매출 (/api/bsn-mst-hq-rtv/shop-list)
- 탭2: 지사별 매출 (/api/bsn-mst-hq-rtv/branch-list)
- 탭3: 상품 합산 조회 (/api/bsn-mst-hq-rtv/goods-list)
- 조회 전용 화면
- DB 쿼리는 bsn_mst_hq_rtv_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from bsnManagement.bsn_mst_hq_rtv_db import (
    fetch_shop_list,
    fetch_branch_list,
    fetch_goods_list,
)

router = APIRouter(prefix="/api/bsn-mst-hq-rtv", tags=["bsn-mst-hq-rtv"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ──────────────────────────────────────────────
# 탭1: 매장별 매출
# ──────────────────────────────────────────────
@router.get("/shop-list")
def get_shop_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    bsn_dt:  str = Query(...,   description="조회일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장별 매출 현황 조회"""
    _get_username(request)

    try:
        return fetch_shop_list(conn, h_id, s_id, b_id, shop_id, bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 매출 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 탭2: 지사별 매출
# ──────────────────────────────────────────────
@router.get("/branch-list")
def get_branch_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    bsn_dt:  str = Query(...,   description="조회일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """지사별 매출 현황 조회"""
    _get_username(request)

    try:
        return fetch_branch_list(conn, h_id, s_id, b_id, shop_id, bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"지사별 매출 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 탭3: 상품 합산 조회
# ──────────────────────────────────────────────
@router.get("/goods-list")
def get_goods_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    gdh_id:  str = Query("",    description="상품 대분류 ID"),
    gdmj_id: str = Query("",    description="상품 중분류 ID"),
    gdmr_id: str = Query("",    description="상품 소분류 ID"),
    merge_kiosk_opt: bool = Query(False, description="키오스크 옵션조합 매핑 적용 (GOODS_KIOSK_OPT_MAP 기준 재집계)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """상품 합산 매출 조회"""
    _get_username(request)

    try:
        return fetch_goods_list(
            conn, h_id, s_id, shop_id, fm_dt, to_dt,
            gdh_id, gdmj_id, gdmr_id,
            merge_kiosk_opt=merge_kiosk_opt,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 합산 조회 오류: {e}") from e
