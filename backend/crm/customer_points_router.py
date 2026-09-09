"""
customer_points_router.py  –  포인트 관리 API 라우터 (/api/customer-points)

- /data: 월별 적립/사용 추이 + 등급별 포인트 요약 + 소멸 임박 (매장 필수)
- 소멸 임박 고객명/전화는 마스킹 (권한자 unmask)
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
from common_db import get_db
from mask_utils import mask_name, mask_tel
from crm._crm_common import get_session, require_access, can_unmask, scope_shop_user
from crm.customer_points_db import fetch_points_summary, save_point_adjustments

router = APIRouter(prefix="/api/customer-points", tags=["포인트관리"])


@router.get("/data")
def get_points_data(
    request: Request,
    h_id:      str = Query(..., description="본사 ID"),
    s_id:      str = Query(..., description="브랜드 ID"),
    shop_id:   str = Query(..., description="매장 ID"),
    fm_dt:     str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:     str = Query(..., description="종료일 YYYY-MM-DD"),
    warn_days: int = Query(30,  description="소멸 임박 기준일수"),
    unmask:    str = Query("N", description="원본 조회 Y/N (권한자만)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)

    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")

    do_unmask = (unmask == "Y") and can_unmask(session)

    try:
        result = fetch_points_summary(conn, h_id, s_id, shop_id, fm_dt, to_dt, warn_days)
        # 소멸 임박 고객 PII 마스킹
        if not do_unmask:
            for r in result.get('expiring', []):
                r['cs_nm'] = mask_name(r.get('cs_nm'))
                r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        result['can_unmask'] = can_unmask(session)
        result['unmasked'] = do_unmask
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"포인트 관리 조회 오류: {e}") from e


# ────────────────── 수동 포인트 조정 (관리자 적립/차감/일괄) ──────────────────

class PointAdjustRequest(BaseModel):
    rows: List[dict]


@router.post("/adjust")
def adjust_points(
    request: Request,
    body: PointAdjustRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL 불가)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    if not can_unmask(session):
        raise HTTPException(status_code=403, detail="포인트 조정 권한이 없습니다.")
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)

    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    if not body.rows:
        raise HTTPException(status_code=400, detail="조정할 데이터가 없습니다.")

    username = session.get("username", "")
    try:
        return save_point_adjustments(conn, h_id, s_id, shop_id, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"포인트 조정 오류: {e}") from e
