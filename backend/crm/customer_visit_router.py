"""
customer_visit_router.py  –  고객 방문분석 API (/api/customer-visit)

- GET /data   : 고객별/매장별/일자별 집계 + KPI
- GET /detail : 방문 세부 거래내역(상한)
PII(cs_nm/cs_mst_tel) 마스킹, 권한자 unmask.
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from mask_utils import mask_name, mask_tel
from crm._crm_common import get_session, require_access, can_unmask, scope_shop_user
from crm.customer_visit_db import fetch_visit_all, fetch_visit_detail

router = APIRouter(prefix="/api/customer-visit", tags=["고객방문분석"])


@router.get("/data")
def get_visit_data(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query("ALL", description="ALL=전체 매장"),
    fm_dt: str = Query(...), to_dt: str = Query(...),
    csmr_id: str = Query("", description="고객등급 필터(빈값=전체)"),
    unmask: str = Query("N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)
    do_unmask = (unmask == "Y") and can_unmask(session)
    try:
        result = fetch_visit_all(conn, h_id, s_id, shop_id, fm_dt, to_dt, csmr_id)
        if not do_unmask:
            for r in result['by_customer']:
                r['cs_nm'] = mask_name(r.get('cs_nm'))
                r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        result['can_unmask'] = can_unmask(session)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"방문분석 조회 오류: {e}") from e


@router.get("/detail")
def get_visit_detail(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    fm_dt: str = Query(...), to_dt: str = Query(...),
    csmr_id: str = Query(""),
    unmask: str = Query("N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)
    do_unmask = (unmask == "Y") and can_unmask(session)
    try:
        result = fetch_visit_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt, csmr_id)
        if not do_unmask:
            for r in result['rows']:
                r['cs_nm'] = mask_name(r.get('cs_nm'))
                r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"방문 세부내역 조회 오류: {e}") from e
