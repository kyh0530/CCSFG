"""
bsn_mst_shop_term_anls_router.py  –  매장별 분석 API (매출분석 > 매장별 분석)
PB 원본: w_bsn_mst_shop_term_anls / DB: bsn_mst_shop_term_anls_db.py
PB open 이벤트: 매장 권한(ccu_st='S') 계정은 사용 불가 → 서버에서도 막는다
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.bsn_mst_shop_term_anls_db import fetch_shop_day

router = APIRouter(prefix="/api/bsn-mst-shop-term-anls", tags=["매장별 분석"])


@router.get("/list")
def get_list(
    request: Request,
    h_id:  str = Query(...,   description="본사 ID"),
    s_id:  str = Query(...,   description="브랜드 ID"),
    fm_dt: str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt: str = Query(...,   description="종료일 YYYY-MM-DD"),
    lang:  str = Query("KOR", description="KOR / JPN (매장명·제목 언어)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if (session.get("ccu_st") or "") == "S":
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")
    try:
        return fetch_shop_day(conn, h_id, s_id, fm_dt, to_dt, "JPN" if lang == "JPN" else "KOR")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
