"""
customer_credit_router.py  –  외상·선불 관리 API 라우터 (/api/customer-credit)

- /data: 외상 미수 현황 + 상세 + 선불잔액 (매장 필수, 조회 전용)
- 고객명/전화 마스킹 (권한자 unmask)
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from mask_utils import mask_name, mask_tel
from crm._crm_common import get_session, require_access, can_unmask, scope_shop_user
from crm.customer_credit_db import fetch_credit

router = APIRouter(prefix="/api/customer-credit", tags=["외상선불관리"])


@router.get("/data")
def get_credit_data(
    request: Request,
    h_id:        str = Query(..., description="본사 ID"),
    s_id:        str = Query(..., description="브랜드 ID"),
    shop_id:     str = Query(..., description="매장 ID"),
    fm_dt:       str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:       str = Query(..., description="종료일 YYYY-MM-DD"),
    only_unpaid: str = Query("Y", description="미납/부분납만 Y/N"),
    unmask:      str = Query("N", description="원본 조회 Y/N (권한자만)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)

    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")

    do_unmask = (unmask == "Y") and can_unmask(session)

    try:
        result = fetch_credit(conn, h_id, s_id, shop_id, fm_dt, to_dt, only_unpaid == "Y")
        if not do_unmask:
            for grp in ('by_customer', 'details', 'prepaid'):
                for r in result.get(grp, []):
                    if 'cs_nm' in r:
                        r['cs_nm'] = mask_name(r.get('cs_nm'))
                    if 'cs_mst_tel' in r:
                        r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        result['can_unmask'] = can_unmask(session)
        result['unmasked'] = do_unmask
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"외상·선불 조회 오류: {e}") from e
