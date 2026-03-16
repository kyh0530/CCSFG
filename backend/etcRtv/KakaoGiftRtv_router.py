"""
카카오선물하기 조회 - FastAPI 라우터
화면명: KakaoGiftRtv (기타관리 - 카카오선물하기 조회)
PB 원본: w_kakao_bsn_crg_rtv
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from etcRtv.KakaoGiftRtv_db import (
    fetch_gift_shop_sum,
    fetch_gift_detail,
    fetch_gift_settlement,
    fetch_gift_settlement_detail,
)

router = APIRouter(prefix="/api/etcRtv/kakaoGift", tags=["카카오선물하기 조회"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ─────────────────────────────────────────────
# 탭1: 매장별 합계
# ─────────────────────────────────────────────
@router.get("/shopSum")
def get_shop_sum(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gift_shop_sum(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 합계 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭2: 세부내역
# ─────────────────────────────────────────────
@router.get("/detail")
def get_detail(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gift_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세부내역 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭3: 정산 집계 (SHINHWA 전용)
# ─────────────────────────────────────────────
@router.get("/settlement")
def get_settlement(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gift_settlement(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"정산 집계 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭4: 정산 상세 (SHINHWA 전용)
# ─────────────────────────────────────────────
@router.get("/settlementDetail")
def get_settlement_detail(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gift_settlement_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"정산 상세 조회 오류: {e}") from e
