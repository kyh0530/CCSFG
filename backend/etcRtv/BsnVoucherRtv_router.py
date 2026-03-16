"""
상품권 조회 - FastAPI 라우터
화면명: BsnVoucherRtv (기타관리 - 상품권 조회)
등록위치: etcRtv 라우터 그룹
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from etcRtv.BsnVoucherRtv_db import (
    fetch_voucher_collect_detail,
    fetch_voucher_issue_sum,
    fetch_voucher_issue_detail,
)

router = APIRouter(prefix="/api/etcRtv/bsnVoucher", tags=["상품권 조회"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ─────────────────────────────────────────────
# 탭1: 매장별 회수 내역
# ─────────────────────────────────────────────
@router.get("/collectDetail")
def get_collect_detail(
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
        return fetch_voucher_collect_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"회수 내역 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭3: 매장별 발행 합계
# ─────────────────────────────────────────────
@router.get("/issueSum")
def get_issue_sum(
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
        return fetch_voucher_issue_sum(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"발행 합계 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭4: 매장별 세부 발행 내역
# ─────────────────────────────────────────────
@router.get("/issueDetail")
def get_issue_detail(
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
        return fetch_voucher_issue_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"발행 내역 조회 오류: {e}") from e
