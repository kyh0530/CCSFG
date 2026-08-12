"""
shop_direct/coupon_router.py — 매장 직접 호출용 고객쿠폰 사용마킹 라우터

CubeStation(cdpos) 가 결제완료/반품 시 매장 토큰으로 호출하여 discount_coupon 의
재사용-방지 마킹(bsn_use_yn)을 갱신한다. crm.customer_coupon_db 의 함수를 그대로
재사용(비즈니스 로직 단일 진실원). h_id/s_id/shop_id 는 토큰 컨텍스트에서 강제 주입.

엔드포인트:
  POST /api/shop-direct/coupon/use         결제완료 → bsn_use_yn='Y' (+bsn_use_dt/bsn_shop_id/bsn_no)
  POST /api/shop-direct/coupon/cancel-use  취소/반품 → 역마킹(이 매장·이 주문이 쓴 건만)

인증:
  X-Shop-Token / X-CC-Id / X-H-Id / X-S-Id / X-Shop-Id  (shop_token_auth)
  bsn_shop_id = 토큰의 shop_id (사용 매장). 위변조 방지: 매장 A 토큰으로 매장 B 쿠폰 조작 불가.
"""
from __future__ import annotations

import logging

import pyodbc
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from shop_token_auth import verify_shop_token, get_shop_db
from crm.customer_coupon_db import mark_coupon_used, cancel_coupon_used

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shop-direct/coupon", tags=["매장직접-쿠폰"])


class CouponUsePayload(BaseModel):
    dst_id: str
    dstc_no: str
    bsn_no: str = ""     # 사용/취소 주문번호 (discount_coupon.bsn_no 에 기록/매칭)


@router.post("/use")
def post_coupon_use(
    payload: CouponUsePayload,
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """결제완료 쿠폰 사용마킹. 이미 사용분은 멱등(marked=0). 반환: { code:0, marked:<n> }."""
    if not (payload.dst_id and payload.dstc_no):
        raise HTTPException(status_code=400, detail="dst_id/dstc_no 가 필요합니다.")
    try:
        n = mark_coupon_used(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"],
            payload.dst_id, payload.dstc_no, payload.bsn_no or "",
        )
        return {"code": 0, "marked": n}
    except Exception as e:
        logger.exception("[shop-direct] coupon/use 실패")
        raise HTTPException(status_code=500, detail=f"쿠폰 사용마킹 오류: {e}") from e


@router.post("/cancel-use")
def post_coupon_cancel_use(
    payload: CouponUsePayload,
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """취소/반품 쿠폰 사용 역마킹. 이 매장·이 주문이 쓴 건만 되돌림. 반환: { code:0, reverted:<n> }."""
    if not (payload.dst_id and payload.dstc_no):
        raise HTTPException(status_code=400, detail="dst_id/dstc_no 가 필요합니다.")
    try:
        n = cancel_coupon_used(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"],
            payload.dst_id, payload.dstc_no, payload.bsn_no or "",
        )
        return {"code": 0, "reverted": n}
    except Exception as e:
        logger.exception("[shop-direct] coupon/cancel-use 실패")
        raise HTTPException(status_code=500, detail=f"쿠폰 사용 역마킹 오류: {e}") from e
