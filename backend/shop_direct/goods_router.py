"""
shop_direct/goods_router.py — 매장 직접 호출용 상품 등록/조회 라우터

CubeKiosk 무인매장 관리자 화면에서 입고 중 신규 상품을 등록할 때 사용.
GD_ID 채번은 K+6자리 시퀀스(K000001~K999999)로 webCC 측에서 수행.

엔드포인트:
  GET  /api/shop-direct/goods/gdmr           소분류 목록 (드롭다운용)
  GET  /api/shop-direct/goods/by-barcode     바코드로 기존 상품 1건 조회
  POST /api/shop-direct/goods/save           상품 1건 신규 등록

인증:
  shop_token_auth.verify_shop_token (cc_id/h_id/s_id/shop_id 컨텍스트 강제 주입)
"""
from __future__ import annotations

import logging
from typing import Any, Dict

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query

from shop_token_auth import verify_shop_token, get_shop_db
from master_data.goods_cret_db import (
    fetch_gdmr_list,
    fetch_goods_by_barcode,
    save_goods_to_shops,
)
from label_print.barcode_rule_db import generate_barcode

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shop-direct/goods", tags=["매장직접-상품등록"])


# ── GD_ID 채번 (K + 6자리, 매장 단위) ──────────────────────
# K000001 ~ K999999 (100만 건 한도). 동시 호출 시 unique 충돌은
# save_goods_to_shops 내부 _check_barcode_conflicts 와 별개의 PK 충돌이므로
# 충돌 시 호출자가 재시도 (CubeKiosk 무인매장은 단일 작업자라 충돌 가능성 매우 낮음).
_GD_ID_PREFIX = "K"
_GD_ID_DIGITS = 6


def _next_kiosk_gd_id(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> str:
    """매장 내 K+6자리 GD_ID 다음 번호.

    SUBSTRING + ISNUMERIC 으로 prefix 영역 정수만 추려 MAX+1.
    LIKE prefix 인덱스 시킹 활용. 풀스캔 방지를 위해 매장 단위 WHERE 필수.
    """
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT ISNULL(MAX(CAST(SUBSTRING(gd_id, {len(_GD_ID_PREFIX) + 1}, {_GD_ID_DIGITS}) AS INT)), 0) + 1
          FROM goods WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND gd_id LIKE ?
           AND LEN(gd_id) = ?
           AND ISNUMERIC(SUBSTRING(gd_id, {len(_GD_ID_PREFIX) + 1}, {_GD_ID_DIGITS})) = 1
        """,
        (h_id, s_id, shop_id, _GD_ID_PREFIX + "%", len(_GD_ID_PREFIX) + _GD_ID_DIGITS),
    )
    row = cur.fetchone()
    n = int(row[0]) if row and row[0] else 1
    if n >= 10 ** _GD_ID_DIGITS:
        raise HTTPException(status_code=409, detail=f"매장 GD_ID 채번 상한 초과({_GD_ID_PREFIX}{'9' * _GD_ID_DIGITS})")
    return f"{_GD_ID_PREFIX}{str(n).zfill(_GD_ID_DIGITS)}"


# ── 1) 소분류 드롭다운 ─────────────────────────────────────
@router.get("/gdmr")
def get_gdmr(
    gdmj_id: str = Query("", description="중분류 ID (빈값=전체)"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """소분류 목록 (입고/상품등록 화면 드롭다운용)"""
    try:
        rows = fetch_gdmr_list(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], gdmj_id or "",
        )
        return rows or []
    except Exception as e:
        logger.exception("[shop-direct] gdmr 실패")
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 2) 바코드로 기존 상품 1건 조회 ─────────────────────────
@router.get("/by-barcode")
def get_by_barcode(
    gd_barcode: str = Query(..., description="바코드"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """바코드로 매장의 기존 상품 1건 조회 (없으면 None).

    상품등록 팝업에서 같은 바코드가 이미 등록됐는지 확인할 때 사용.
    """
    try:
        bc = (gd_barcode or "").strip()
        if not bc:
            return None
        return fetch_goods_by_barcode(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], bc)
    except Exception as e:
        logger.exception("[shop-direct] goods/by-barcode 실패")
        raise HTTPException(status_code=500, detail=f"바코드 조회 오류: {e}") from e


# ── 2-2) 규칙 기반 자동 바코드 1건 생성 ────────────────────
@router.get("/generate-barcode")
def get_generate_barcode(
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """ID_ENV(IDE_NO=1) 규칙에 따라 다음 바코드 1건 생성.

    상품등록 팝업의 [자동생성] 버튼용. 규칙이 없으면 webCC 기본값(38/6/3)으로
    생성한다. DB 쓰기 없음(MAX+1 조회 + 난수) — 실제 중복 검증은 저장 시 수행.
    """
    try:
        return generate_barcode(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"])
    except Exception as e:
        logger.exception("[shop-direct] goods/generate-barcode 실패")
        raise HTTPException(status_code=500, detail=f"바코드 생성 오류: {e}") from e


# ── 3) 상품 등록 (1건) ─────────────────────────────────────
@router.post("/save")
def post_save(
    body: Dict[str, Any] = Body(..., description="{ goods_row: { ... } }"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """상품 1건 신규 등록.

    요청 body 형식:
        { "goods_row": { gd_nm, gdmr_id, gd_uc, gd_prs_uc, gd_barcode,
                          gd_tax_st, ... GoodsRetailCretMobile.buildNewItem 필드 } }

    동작:
      1. body.goods_row 의 h_id/s_id/shop_id 는 토큰 컨텍스트로 덮어씀 (위변조 방지)
      2. gd_id 미지정 시 K+6자리 채번
      3. _isNew=True 로 설정 후 save_goods_to_shops 호출
      4. 결과의 new_ids[0].gd_id 반환

    유의:
      - gd_id 가 채번된 후 _check_barcode_conflicts(같은 매장 내 바코드 중복) 검증
      - 바코드 중복 시 ValueError → 400 변환
    """
    try:
        row = (body or {}).get("goods_row") or {}
        if not isinstance(row, dict):
            raise HTTPException(status_code=400, detail="goods_row 형식이 올바르지 않습니다.")

        gd_nm = (row.get("gd_nm") or "").strip()
        if not gd_nm:
            raise HTTPException(status_code=400, detail="상품명을 입력하세요.")

        gdmr_id = (row.get("gdmr_id") or "").strip()
        if not gdmr_id:
            raise HTTPException(status_code=400, detail="소분류를 선택하세요.")

        # 토큰 컨텍스트 강제 주입 (위변조 방지)
        row["h_id"]    = ctx["h_id"]
        row["s_id"]    = ctx["s_id"]
        row["shop_id"] = ctx["shop_id"]

        # gd_id 결정:
        #   비어있으면 → 신규 (K+6자리 채번 + INSERT)
        #   값 있음    → 기존 행 UPDATE
        gd_id_in = (row.get("gd_id") or "").strip()
        if not gd_id_in:
            row["gd_id"] = _next_kiosk_gd_id(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"])
            row["_isNew"] = True
        else:
            row["_isNew"] = False  # 기존 상품 UPDATE
        # gd_prt_nm 자동 채움 (PB ue_dw_validation 동일)
        if not (row.get("gd_prt_nm") or "").strip():
            row["gd_prt_nm"] = gd_nm

        try:
            result = save_goods_to_shops(
                conn, ctx["h_id"], ctx["s_id"],
                target_shop_ids=[ctx["shop_id"]],
                goods_rows=[row],
                username=ctx["username"],
            )
        except ValueError as ve:
            # 바코드 중복 등 사전 검증 실패
            raise HTTPException(status_code=400, detail=str(ve)) from ve

        # 채번된 gd_id 회신
        new_ids = (result or {}).get("new_ids") or []
        gd_id_saved = new_ids[0]["gd_id"] if new_ids else row.get("gd_id", "")

        return {
            "code": 0,
            "gd_id": gd_id_saved,
            "saved": (result or {}).get("saved", 0),
            "message": "저장 완료",
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] goods/save 실패")
        raise HTTPException(status_code=500, detail=f"상품 저장 오류: {e}") from e
