"""
상품권 사용 현황 - FastAPI 라우터  (영업분석 > 상품권 사용 현황, PB w_bsn_voucher_rtv)
  GET /api/etcRtv/bsnVoucher/list?kind=collect|issueSum|issueDtl&h_id&s_id&shop_id&fm_dt&to_dt → {dw, args, rows}
  화면 배치는 /api/pbdw/specs (PbGrid). DB: BsnVoucherRtv_db.py
[CCSFG 2026-11-13] /collectDetail·/issueSum·/issueDetail(손으로 옮긴 SQL) → /list(PB 양식 SQL 그대로) 하나로, 계정 범위 확인 추가
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from etcRtv.BsnVoucherRtv_db import DW, fetch

router = APIRouter(prefix="/api/etcRtv/bsnVoucher", tags=["상품권 사용 현황"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_list(
    request: Request,
    kind:    str = Query(...,   description="collect 회수 내역 · issueSum 발행 합계 · issueDtl 세부 발행 내역"),
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (비우면 전체 — PB 도 브랜드 검사 없음)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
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
        return fetch(conn, kind, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
