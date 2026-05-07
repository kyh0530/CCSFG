"""
shop_direct/sorder_router.py — 매장 직접 호출용 입고 라우터

CubeStation/CubeKiosk 등 매장 측 프로세스가 세션 로그인 없이 매장 토큰으로
입고를 등록하는 엔드포인트. 기존 stock.prs_sorder_cret_db 의 함수를 그대로
호출하여 재고관리 로직(apply_stock_sorder)까지 100% 재사용한다.

엔드포인트:
  GET  /api/shop-direct/sorder/goods-by-barcode   바코드로 상품 1건 조회 (현재고 포함)
  POST /api/shop-direct/sorder/save               헤더 자동 생성 + 상세 저장 + 재고 반영

인증:
  X-Shop-Token / X-CC-Id / X-H-Id / X-S-Id / X-Shop-Id  (shop_token_auth)
  h_id/s_id/shop_id 는 토큰 컨텍스트에서 강제 주입 — body의 동일 필드는 무시됨
  (위변조 방지: 매장 A 토큰으로 매장 B에 INSERT 불가).
"""
from __future__ import annotations

import logging
from datetime import datetime, date
from typing import List

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel

from shop_token_auth import verify_shop_token, get_shop_db
from stock.prs_sorder_cret_db import (
    fetch_goods_for_sorder_by_barcode,
    create_sorder_header,
    save_sorder_detail,
    apply_stock_sorder,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shop-direct/sorder", tags=["매장직접-입고"])


# ── 요청 모델 ──────────────────────────────────────────────
class SoDetailItem(BaseModel):
    gd_id: str
    sog_qty: float = 0
    sog_si_qty: float = 0
    sog_uc: float = 0
    gd_tax_st: str = "V"
    memo: str = ""
    live_yn: str = "Y"


class SoDirectSavePayload(BaseModel):
    """매장 직접 입고 저장 요청.

    so_dt 미지정 시 서버 today 사용. so_no 미지정/0이면 헤더 신규 생성.
    """
    so_dt: str | None = None              # YYYY-MM-DD (없으면 today)
    so_no: int | None = None              # None/0 이면 신규 헤더 생성
    memo: str = ""
    detail_list: List[SoDetailItem]


# ── 1) 바코드로 입고용 상품 1건 조회 ───────────────────────
@router.get("/goods-by-barcode")
def get_goods_by_barcode(
    gd_barcode: str = Query(..., description="바코드"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """바코드 1건 조회 (없으면 data=None).

    CubeKiosk가 스캔 즉시 호출 → 매칭 실패 시 신규 상품 등록 팝업으로 분기.
    """
    try:
        bc = (gd_barcode or "").strip()
        if not bc:
            return {"code": 0, "data": None}
        data = fetch_goods_for_sorder_by_barcode(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], bc,
        )
        return {"code": 0, "data": data}
    except Exception as e:
        logger.exception("[shop-direct] goods-by-barcode 실패")
        raise HTTPException(status_code=500, detail=f"바코드 조회 오류: {e}") from e


# ── 2) 입고 저장 (헤더 신규 + 상세 + 재고 반영) ────────────
@router.post("/save")
def post_save(
    payload: SoDirectSavePayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """매장 직접 입고 저장.

    동작:
      1. so_dt = payload.so_dt 또는 today
      2. so_no 가 비어있으면 create_sorder_header 로 신규 채번
      3. save_sorder_detail 로 상세 INSERT/UPDATE
      4. apply_stock_sorder 로 stock_book + goods.stk_qty 반영
      모두 같은 conn 트랜잭션에서 실행 (각 함수 내부에서 commit).

    반환: { code: 0, so_no: <int>, so_dt: 'YYYY-MM-DD', message: '저장 완료' }
    """
    try:
        if not payload.detail_list:
            raise HTTPException(status_code=400, detail="입고 상세가 없습니다.")

        # 1. 영업일자
        so_dt_str = (payload.so_dt or "").strip()
        if so_dt_str:
            so_dt_obj = datetime.strptime(so_dt_str, "%Y-%m-%d").date()
        else:
            so_dt_obj = date.today()

        h_id, s_id, shop_id, username = (
            ctx["h_id"], ctx["s_id"], ctx["shop_id"], ctx["username"],
        )

        # 2. 헤더 채번 (필요 시)
        so_no = payload.so_no or 0
        if so_no <= 0:
            hdr = create_sorder_header(conn, h_id, s_id, shop_id, so_dt_obj, username)
            so_no = int(hdr["so_no"])

        # 3. 상세 저장
        result = save_sorder_detail(
            conn, h_id, s_id, shop_id, so_dt_obj, so_no,
            [item.dict() for item in payload.detail_list],
            username, payload.memo or "",
        )
        if result.get("code") != 0:
            raise HTTPException(status_code=500, detail=result.get("message", "저장 실패"))

        # 4. 재고 반영 (stock_book + goods.stk_qty)
        ret = apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt_obj, username)
        if ret != 0:
            raise HTTPException(status_code=500, detail="재고 반영 실패")

        return {
            "code": 0,
            "so_no": so_no,
            "so_dt": so_dt_obj.isoformat(),
            "message": "저장 완료",
        }
    except HTTPException:
        raise
    except Exception as e:
        # 부분 commit 가능성 — 호출자에게 명확히 전달, 매장 측이 재시도/안내
        logger.exception("[shop-direct] sorder/save 실패")
        raise HTTPException(status_code=500, detail=f"입고 저장 오류: {e}") from e
