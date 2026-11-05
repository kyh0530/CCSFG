"""
customer_shop_pnt_rtv_router.py  –  매장 포인트 현황 API
PB 원본: w_customer_shop_pnt_rtv / DB: customer_shop_pnt_rtv_db.py
권한(원본 보기·매장 계정 매장 고정)은 customer_rtv_common.
"""

import re
from datetime import date

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_rtv_common import can_unmask, scope_shop, session_of, want_unmask
from business.customer_shop_pnt_rtv_db import MAX_DAYS, NUM_KEYS, fetch_tab, parse_num_cond

router = APIRouter(prefix="/api/customer-shop-pnt", tags=["매장 포인트 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")
_NUM_LABEL = {"card": "결제 카드 수", "amt": "매출액", "add": "적립P", "use": "사용P"}


@router.get("/list")
def get_list(request: Request, tab: int = Query(1, ge=1, le=4, description="1 고객별 / 2 매장별 / 3 건별 / 4 매장 고객별"),
             h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(""), to_dt: str = Query(""),
             kw_nm: str = Query("", description="고객명 포함 (탭3·4)"), kw_id: str = Query("", description="고객ID 같음 (탭4)"),
             card: str = Query(""), amt: str = Query(""), add: str = Query(""), use: str = Query(""),
             unmask: str = Query("N"), conn: pyodbc.Connection = Depends(get_db)):
    session = session_of(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if tab != 1:
        if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
            raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
        if tab == 4 and (date.fromisoformat(to_dt) - date.fromisoformat(fm_dt)).days > MAX_DAYS:
            raise HTTPException(status_code=400, detail="기간 설정은 6개월 이상 할 수 없습니다.")   # PB f_msg(201)
    num = {}
    for k, v in {"card": card, "amt": amt, "add": add, "use": use}.items():
        try:
            c = parse_num_cond(v)
        except ValueError:
            raise HTTPException(status_code=400, detail=f"{_NUM_LABEL[k]} 검색은 숫자로 넣어 주세요. (예: >3, <1000, 5)")
        if c is not None and k in NUM_KEYS:
            num[k] = c
    do_unmask = want_unmask(session, unmask)
    h_id, s_id, shop_id = scope_shop(session, h_id, s_id, shop_id)
    try:
        d = fetch_tab(conn, tab, h_id, s_id or "", shop_id or "ALL", fm_dt, to_dt,
                      kw_nm.strip(), kw_id.strip(), num if tab == 4 else {}, do_unmask)
        d["can_unmask"] = can_unmask(session)
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
