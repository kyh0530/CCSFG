"""
dashboard_partner_router.py  –  파트너 대시보드 API 라우터

파트너(ca_security 인증, ccu_st='P')는 담당 본사가 여러 개라
본사 대시보드(/api/dashboard/hq)의 h_id 1개 기준 매출과 맞지 않는다.
→ p_id 기준으로 담당 본사 전체의 매장 개점 현황을 반환한다.

GET /api/dashboard/partner/open-status?bsn_dt=YYYY-MM-DD
"""

import pyodbc
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from dashboard_router import _cache_get, _cache_set, _get_ttl
from dashboard_partner_db import fetch_partner_open_status, prev_day

router = APIRouter(prefix="/api/dashboard/partner", tags=["dashboard-partner"])


def _require_partner(request: Request) -> dict:
    """파트너 세션 확인 후 p_id 반환. 파트너가 아니면 403."""
    from main import _get_current_session   # 순환 참조 방지

    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인 필요")

    is_partner = (session.get("auth_type") == "partner" or session.get("ccu_st") == "P")
    if not is_partner:
        raise HTTPException(status_code=403, detail="파트너 전용 대시보드입니다.")

    if session.get("cc_id") == "PARTNER":
        raise HTTPException(status_code=400, detail="접속할 서버(센터)를 먼저 선택하세요.")

    p_id = (session.get("p_id") or "").strip()
    if not p_id:
        raise HTTPException(
            status_code=400,
            detail=f"파트너 ID(p_id)가 없습니다. ca_security의 '{session.get('username','')}' 등록 정보를 확인하세요.",
        )
    return session


@router.get("/open-status")
def get_partner_open_status(
    request: Request,
    bsn_dt: str = Query(default="", description="기준 영업일 YYYY-MM-DD (미지정 시 오늘)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """파트너 담당 본사/브랜드별 매장 개점 현황 + 전체 KPI"""
    session = _require_partner(request)
    p_id = (session.get("p_id") or "").strip()

    if not bsn_dt:
        bsn_dt = date.today().strftime("%Y-%m-%d")

    cache_key = f"partner_open:{session.get('cc_id','')}:{p_id}:{bsn_dt}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    try:
        data = fetch_partner_open_status(conn, p_id, bsn_dt)
        result = {
            "bsn_dt":  bsn_dt,
            "prev_dt": prev_day(bsn_dt),
            "p_id":    p_id,
            "summary": data["summary"],
            "rows":    data["rows"],
        }
        _cache_set(cache_key, result, _get_ttl(bsn_dt))
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"파트너 대시보드 조회 오류: {e}") from e
