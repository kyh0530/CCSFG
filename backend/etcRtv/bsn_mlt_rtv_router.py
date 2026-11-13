"""
식권 사용 현황 - FastAPI 라우터 (/api/bsn-mlt, PB w_bsn_mlt_rtv)
  GET /list?kind=gd_term|term (PB 양식 그대로) · /vcr-list (식권 고르기) · /term-month (월 내역 합계 교차표)
  [CCSFG 2026-11-13] /gd-term·/term(손으로 옮긴 SQL) → /list
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from etcRtv.bsn_mlt_rtv_db import DW, fetch_mlt_term_month, fetch_report, fetch_vcr_list

router = APIRouter(prefix="/api/bsn-mlt", tags=["식권조회"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 탭1 상세 · 탭2 집계 — PB 양식 그대로 (2026-11-13) ──
@router.get("/list")
def get_list(
    request: Request,
    kind:    str = Query(...,   description="gd_term 상세 · term 집계"),
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (비우면 전체 — PB 도 브랜드 검사 없음)"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _session(request)
    if kind not in DW:
        raise HTTPException(status_code=400, detail="탭 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_report(conn, kind, h_id, s_id, b_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"식권 조회 오류: {e}") from e


@router.get("/vcr-list")
def get_vcr_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """식권 고르기 목록 (PB dw_ts d_voucher_dddw_list)"""
    session = _session(request)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_vcr_list(conn, h_id, s_id, shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"식권 목록 조회 오류: {e}") from e


# ── 탭3: 월별 크로스탭 ──
@router.get("/term-month")
def get_mlt_term_month(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_mlt_term_month(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"식권 월별 조회 오류: {e}") from e
