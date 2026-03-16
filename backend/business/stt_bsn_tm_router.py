"""
stt_bsn_tm_router.py – 시간대별 분석 API 라우터
- GET /api/stt-bsn-tm/crg       : 시간대별 매출 분석
- GET /api/stt-bsn-tm/bill-cnt  : 시간대별 요일 건수 분석
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from business.stt_bsn_tm_db import fetch_stt_bsn_tm_crg, fetch_stt_bsn_tm_bill_cnt

router = APIRouter(prefix="/api/stt-bsn-tm", tags=["stt-bsn-tm"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    return session.get("username", "")


@router.get("/crg")
def get_crg(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    sbt_st: str = Query("STO"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """시간대별 매출 분석 (탭1)"""
    _get_username(request)  # 인증 확인
    if sbt_st not in ("STO", "STS"):
        raise HTTPException(status_code=400, detail="sbt_st는 STO 또는 STS만 허용됩니다.")
    try:
        data = fetch_stt_bsn_tm_crg(conn, h_id, s_id, shop_id, sbt_st, fm_dt, to_dt)
        return {"data": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시간대별 매출 조회 오류: {e}") from e


@router.get("/bill-cnt")
def get_bill_cnt(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query(...),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """시간대별 요일 건수 분석 (탭2) – 특정 매장만 가능"""
    _get_username(request)  # 인증 확인
    if not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 선택해야 합니다.")
    try:
        data = fetch_stt_bsn_tm_bill_cnt(conn, h_id, s_id, shop_id, fm_dt, to_dt)
        return {"data": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시간대별 건수 조회 오류: {e}") from e
