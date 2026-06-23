"""
customer_profile_router.py  –  고객 360 프로필 API 라우터 (/api/customer-profile)

좌측 고객 검색은 기존 /api/customer-cret/list 재사용.
여기서는 선택 고객 1명의 360 상세만 제공.
profile 은 mask_customer 로 마스킹(권한자 unmask).
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from mask_utils import mask_customer
from crm._crm_common import get_session, require_access, can_unmask, scope_shop_user
from crm.customer_profile_db import fetch_profile, fetch_360_detail

router = APIRouter(prefix="/api/customer-profile", tags=["고객360"])


@router.get("/360")
def get_customer_360(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    cs_id:   str = Query(..., description="고객 ID"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    unmask:  str = Query("N", description="원본 조회 Y/N (권한자만)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)

    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")

    do_unmask = (unmask == "Y")
    if do_unmask and not can_unmask(session):
        raise HTTPException(status_code=403, detail="고객 원본 조회 권한이 없습니다.")

    try:
        profile = fetch_profile(conn, h_id, s_id, shop_id, cs_id)
        if profile is None:
            raise HTTPException(status_code=404, detail="고객을 찾을 수 없습니다.")
        detail = fetch_360_detail(conn, h_id, s_id, shop_id, cs_id, fm_dt, to_dt)
        return {
            "profile": mask_customer(profile, unmask=do_unmask),
            "can_unmask": can_unmask(session),
            "unmasked": do_unmask,
            **detail,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"고객 360 조회 오류: {e}") from e
