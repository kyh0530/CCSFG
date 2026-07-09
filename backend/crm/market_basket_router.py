"""
market_basket_router.py  –  장바구니/교차구매 분석 API (/api/market-basket)

- /data: 연관규칙(상품쌍) + 빈출 상품 (매장 필수)
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from crm._crm_common import get_session, require_access, scope_shop_user
from crm.market_basket_db import fetch_basket

router = APIRouter(prefix="/api/market-basket", tags=["장바구니분석"])


@router.get("/data")
def get_basket_data(
    request: Request,
    h_id:    str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
    fm_dt:   str = Query(...), to_dt: str = Query(...),
    top_n:   int = Query(40, description="분석 상품 TOP-N"),
    min_support_cnt: int = Query(3, description="최소 동시구매 건수"),
    exclude_zero: bool = Query(True, description="0원 상품(증정·서비스) 제외"),
    exclude_opt: bool = Query(True, description="옵션하위 상품(gd_opt_yn=Y) 제외"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        return fetch_basket(conn, h_id, s_id, shop_id, fm_dt, to_dt, top_n, min_support_cnt,
                            exclude_zero, exclude_opt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"장바구니 분석 오류: {e}") from e
