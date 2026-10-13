"""
shop_direct/product_entry_router.py — 매장 직접 호출용 생산등록(당일생산관리) 라우터

CubeStation(cdpos) 이 세션 로그인 없이 매장 토큰으로 생산내역을 등록하는 엔드포인트.
기존 product.product_entry_cret_db 의 함수를 그대로 호출하여 저장 로직과
재고 반영(apply_stock_pdt_entry)까지 100% 재사용한다. (sorder_router 와 동일 구조)

엔드포인트:
  GET  /api/shop-direct/product-entry/list            생산가능 품목 + 당일 생산내역 + 전일 통계
  GET  /api/shop-direct/product-entry/day-goods-qty   그 생산일 gd별 생산합계 (매장 로컬 재고 반영용)
  POST /api/shop-direct/product-entry/save            생산내역 저장 + STOCK_BOOK 반영
  POST /api/shop-direct/product-entry/delete-day      해당 일자 생산내역 전체 무효화 + 재고 역반영

인증:
  X-Shop-Token / X-CC-Id / X-H-Id / X-S-Id / X-Shop-Id  (shop_token_auth)
  h_id/s_id/shop_id 는 토큰 컨텍스트에서 강제 주입 — body의 동일 필드는 무시됨
  (위변조 방지: 매장 A 토큰으로 매장 B에 INSERT 불가).

SUSER_ID:
  PRODUCT_ENTRY PK 구성요소. 매장 단말은 로그인 직원 개념이 없으므로 호출자(cubestation)가
  pos_id 를 suser_id 로 넘긴다. 미지정 시 ctx['username'] 으로 폴백.
  → 같은 매장의 생산 장부가 하나로 유지되어 일자 단위 멱등이 보장된다.
"""
from __future__ import annotations

import logging
from datetime import datetime, date

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel

from shop_token_auth import verify_shop_token, get_shop_db
from product.product_entry_cret_db import (
    fetch_producible_goods,
    fetch_product_entry_day_goods_qty,
    save_product_entries,
    delete_day_entries,
)
from stock.stock_helper_db import apply_stock_pdt_entry

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shop-direct/product-entry", tags=["매장직접-생산등록"])


# ── 요청 모델 ──────────────────────────────────────────────
class PdtDirectSavePayload(BaseModel):
    """매장 직접 생산등록 저장 요청.

    prd_dt 미지정 시 서버 today 사용. prd_qty=0 행은 db 함수가 자동 skip.
    """
    prd_dt: str | None = None             # YYYY-MM-DD (없으면 today)
    suser_id: str | None = None           # 미지정 시 ctx['username']
    oper_id: str | None = None            # 실제 작성자 (CRET_USRID/MOD_USRID 기록용)
    rows: list[dict] = []                 # [{prd_id, prd_qty, prd_uc, memo?}]


class PdtDirectDeletePayload(BaseModel):
    prd_dt: str | None = None
    suser_id: str | None = None
    oper_id: str | None = None


# ── 공통 헬퍼 ──────────────────────────────────────────────
def _parse_prd_dt(prd_dt_str: str) -> date:
    """'YYYY-MM-DD' 문자열 → date. 형식 오류는 400."""
    try:
        return datetime.strptime((prd_dt_str or "").strip(), "%Y-%m-%d").date()
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"날짜 형식 오류(YYYY-MM-DD): {prd_dt_str}") from e


def _resolve_ids(ctx: dict, suser_id: str | None, oper_id: str | None) -> tuple[str, str]:
    """(suser_id, username) 확정. suser_id 는 PK, username 은 감사컬럼."""
    su = (suser_id or "").strip() or (ctx.get("username") or "").strip()
    if not su:
        raise HTTPException(status_code=400, detail="작성자 정보가 없습니다.")
    usr = (oper_id or "").strip() or su
    return su, usr


# ── 1) 생산가능 품목 + 당일 생산내역 조회 ──────────────────
@router.get("/list")
def get_list(
    prd_dt: str = Query(..., description="생산일자 YYYY-MM-DD"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """생산가능 품목(PRODUCT ∪ goods.GD_PDT_YN='Y')을 0수량으로 깔고
    당일 생산내역 + 전일 생산/판매/폐기 통계를 함께 반환.

    순서는 생산품등록의 생산표 순서를 따르되, 묶음 제목 줄·빈 줄은 넣지 않는다
    (include_lines 기본 False) — 배포된 CubeStation·CDPos 가 제목 줄을 상품으로 보고
    수량칸을 띄우지 않도록. POS 에도 보이려면 POS 쪽 화면 수정 후 켠다."""
    try:
        prd_dt_obj = _parse_prd_dt(prd_dt)
        data = fetch_producible_goods(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], prd_dt_obj)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] product-entry/list 실패")
        raise HTTPException(status_code=500, detail=f"생산품목 조회 오류: {e}") from e


# ── 2) 그 생산일 gd별 생산합계 (로컬 재고 반영용) ──────────
@router.get("/day-goods-qty")
def get_day_goods_qty(
    prd_dt: str = Query(..., description="생산일자 YYYY-MM-DD"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """그 생산일 gd별 생산수량 절대합계. cubestation 이 저장/삭제 후 호출해
    cdpos 로컬 stock_book 당일행 STK_PDT_QTY 로 반영(멱등)."""
    try:
        prd_dt_obj = _parse_prd_dt(prd_dt)
        data = fetch_product_entry_day_goods_qty(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], prd_dt_obj)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] product-entry/day-goods-qty 실패")
        raise HTTPException(status_code=500, detail=f"생산합계 조회 오류: {e}") from e


# ── 3) 생산내역 저장 ───────────────────────────────────────
@router.post("/save")
def post_save(
    payload: PdtDirectSavePayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """매장 직접 생산등록 저장.

    동작:
      1. prd_dt = payload.prd_dt 또는 today
      2. save_product_entries — 동일 (매장,suser,일자) 전체 LIVE_YN='N' 후 PRD_NO 1부터 재채번
      3. apply_stock_pdt_entry — STOCK_BOOK.stk_pdt_qty + GOODS.stk_qty 반영

    반환: { code: 0, saved: <int>, prd_dt: 'YYYY-MM-DD', stock_applied: <bool>, message }
    """
    try:
        prd_dt_str = (payload.prd_dt or "").strip()
        prd_dt_obj = _parse_prd_dt(prd_dt_str) if prd_dt_str else date.today()

        h_id, s_id, shop_id = ctx["h_id"], ctx["s_id"], ctx["shop_id"]
        suser_id, username = _resolve_ids(ctx, payload.suser_id, payload.oper_id)

        result = save_product_entries(
            conn, h_id, s_id, shop_id, suser_id, prd_dt_obj, payload.rows or [], username)

        # STOCK_BOOK 반영 (goods.GD_PDT_YN='Y' 인 항목만).
        #   반환 -2 = 매장 CC 재고관리 미사용(정상 skip), -1 = DB 오류.
        rc = apply_stock_pdt_entry(conn, h_id, s_id, shop_id, prd_dt_obj, username)
        if rc == -1:
            logger.warning("[shop-direct] product-entry/save — CC 재고반영 실패 (저장은 성공) "
                           "shop_id=%s prd_dt=%s", shop_id, prd_dt_obj)

        return {
            "code": 0,
            "saved": (result or {}).get("saved", 0),
            "prd_dt": prd_dt_obj.isoformat(),
            "stock_applied": rc == 0,
            "message": "저장 완료",
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] product-entry/save 실패")
        raise HTTPException(status_code=500, detail=f"생산내역 저장 오류: {e}") from e


# ── 4) 해당 일자 생산내역 전체 삭제 ────────────────────────
@router.post("/delete-day")
def post_delete_day(
    payload: PdtDirectDeletePayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """해당 (매장, suser, 일자) 생산내역 전체 무효화(LIVE_YN='N') + 재고 역반영.

    반환: { code: 0, deleted: <int>, prd_dt: 'YYYY-MM-DD', message }
    """
    try:
        prd_dt_str = (payload.prd_dt or "").strip()
        if not prd_dt_str:
            raise HTTPException(status_code=400, detail="생산일자가 필요합니다.")
        prd_dt_obj = _parse_prd_dt(prd_dt_str)

        h_id, s_id, shop_id = ctx["h_id"], ctx["s_id"], ctx["shop_id"]
        suser_id, username = _resolve_ids(ctx, payload.suser_id, payload.oper_id)

        result = delete_day_entries(conn, h_id, s_id, shop_id, suser_id, prd_dt_obj, username)
        apply_stock_pdt_entry(conn, h_id, s_id, shop_id, prd_dt_obj, username)

        return {
            "code": 0,
            "deleted": (result or {}).get("deleted", 0),
            "prd_dt": prd_dt_obj.isoformat(),
            "message": "삭제 완료",
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] product-entry/delete-day 실패")
        raise HTTPException(status_code=500, detail=f"생산내역 삭제 오류: {e}") from e
