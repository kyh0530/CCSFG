"""
shop_direct/sorder_router.py — 매장 직접 호출용 입고 라우터

CubeStation/CubeKiosk 등 매장 측 프로세스가 세션 로그인 없이 매장 토큰으로
입고를 등록하는 엔드포인트. 기존 stock.prs_sorder_cret_db 의 함수를 그대로
호출하여 재고관리 로직(apply_stock_sorder)까지 100% 재사용한다.

엔드포인트:
  GET  /api/shop-direct/sorder/goods-by-barcode   바코드로 상품 1건 조회 (현재고 포함)
  GET  /api/shop-direct/sorder/goods-list         입고용 상품 목록 (상품명 검색·추가용)
  GET  /api/shop-direct/sorder/day-goods-qty      그 영업일 gd별 입고합계 (매장 로컬 재고 반영용)
  GET  /api/shop-direct/sorder/month-summary      월별 입고 요약 (달력 배지용 — 일자별 입고장 수)
  GET  /api/shop-direct/sorder/header-list        입고일 기준 입고장 헤더 목록
  GET  /api/shop-direct/sorder/detail-list        입고장 1건 상세 목록
  POST /api/shop-direct/sorder/save               헤더 자동 생성 + 상세 저장 + 재고 반영
  POST /api/shop-direct/sorder/cancel-detail      상세 1건 취소(live_yn='N') + 재고 역반영
  POST /api/shop-direct/sorder/delete             입고장 삭제 + 재고 역반영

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
    fetch_goods_for_sorder,
    fetch_sorder_header_list,
    fetch_sorder_month_summary,
    fetch_sorder_detail_list,
    fetch_sorder_day_goods_qty,
    create_sorder_header,
    save_sorder_detail,
    apply_stock_sorder,
    cancel_sorder_detail,
    delete_sorder,
    fetch_sorder_bookmark_list,
    add_sorder_bookmark,
    remove_sorder_bookmark,
    remove_sorder_bookmark_by_gd,
    reorder_sorder_bookmark,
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


class SoCancelPayload(BaseModel):
    """입고 상세 1건 취소 요청."""
    so_dt: str                            # YYYY-MM-DD
    so_no: int
    sog_no: int


class SoDeletePayload(BaseModel):
    """입고장 삭제 요청."""
    so_dt: str                            # YYYY-MM-DD
    so_no: int


# ── 즐겨찾기 요청 모델 ─────────────────────────────────────
class BookmarkAddPayload(BaseModel):
    """즐겨찾기 등록. sogb_main_no=그룹(기본 1). trd_id 는 cdpos 공백 고정."""
    gd_id: str
    sogb_main_no: int = 1


class BookmarkRemovePayload(BaseModel):
    """즐겨찾기 삭제 — 키(main_no+sogb_no) 또는 상품(gd_id) 중 하나."""
    sogb_main_no: int | None = None
    sogb_no: int | None = None
    gd_id: str | None = None


class BookmarkReorderItem(BaseModel):
    sogb_main_no: int
    sogb_no: int
    sort_no: int


class BookmarkReorderPayload(BaseModel):
    items: List[BookmarkReorderItem]


def _parse_so_dt(so_dt_str: str) -> date:
    """'YYYY-MM-DD' 문자열 → date. 형식 오류는 400."""
    try:
        return datetime.strptime((so_dt_str or "").strip(), "%Y-%m-%d").date()
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"날짜 형식 오류(YYYY-MM-DD): {so_dt_str}") from e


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


# ── 3) 입고용 상품 목록 (상품명 검색·추가용) ───────────────
@router.get("/goods-list")
def get_goods_list(
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """입고 대상 상품 전체 목록 (gd_sorder_yn='Y').

    CDPos 가 최초 1회 로드 → 상품명/바코드/ID 클라이언트 필터로 추가.
    반환 행에 gd_sorder_uc/gd_tax_st 포함 → 추가 시 부가 조회 불필요.
    """
    try:
        data = fetch_goods_for_sorder(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"])
        return {"code": 0, "data": data}
    except Exception as e:
        logger.exception("[shop-direct] sorder/goods-list 실패")
        raise HTTPException(status_code=500, detail=f"상품 목록 조회 오류: {e}") from e


# ── 3-2) 그 영업일 gd별 입고합계 (매장 로컬 재고 반영용) ────
@router.get("/day-goods-qty")
def get_day_goods_qty(
    so_dt: str = Query(..., description="입고일 YYYY-MM-DD"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """그 영업일 gd별 입고수량 절대합계. cubestation 이 저장/취소/삭제 후 호출해
    cdpos 로컬 stock_book 당일행 STK_PRS_QTY 로 반영(멱등)."""
    try:
        so_dt_obj = _parse_so_dt(so_dt)
        data = fetch_sorder_day_goods_qty(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], so_dt_obj)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/day-goods-qty 실패")
        raise HTTPException(status_code=500, detail=f"입고합계 조회 오류: {e}") from e


# ── 3-1) 월별 입고 요약 (달력 배지) ────────────────────────
@router.get("/month-summary")
def get_month_summary(
    ym: str = Query(..., description="조회 월 YYYY-MM (또는 YYYYMM)"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """월별 입고 요약 — 입고일별 입고장 수.

    CDPos 매입등록 입고일 달력에서 날짜 밑에 그날 입고장 수를 표시하는 데 쓴다.
    반환: { code:0, data:[{so_dt:'YYYY-MM-DD', so_cnt}, ...] }
    (품목수·수량은 배지가 안 쓰고 so_goods 반복 조회 비용만 들어 제거했다 — db 함수 주석 참고)
    """
    try:
        digits = "".join(ch for ch in (ym or "") if ch.isdigit())
        if len(digits) < 6:
            raise HTTPException(status_code=400, detail=f"월 형식 오류(YYYY-MM): {ym}")
        y, m = int(digits[:4]), int(digits[4:6])
        if not (1 <= m <= 12):
            raise HTTPException(status_code=400, detail=f"월 범위 오류: {ym}")
        first_day = date(y, m, 1)
        next_first = date(y + 1, 1, 1) if m == 12 else date(y, m + 1, 1)
        data = fetch_sorder_month_summary(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], first_day, next_first)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/month-summary 실패")
        raise HTTPException(status_code=500, detail=f"월별 입고 요약 조회 오류: {e}") from e


# ── 4) 입고장 헤더 목록 (날짜별) ───────────────────────────
@router.get("/header-list")
def get_header_list(
    so_dt: str = Query(..., description="입고일 YYYY-MM-DD"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """입고일 기준 입고장 목록 + so_goods 품목수/수량 집계."""
    try:
        so_dt_obj = _parse_so_dt(so_dt)
        data = fetch_sorder_header_list(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], so_dt_obj)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/header-list 실패")
        raise HTTPException(status_code=500, detail=f"입고장 조회 오류: {e}") from e


# ── 5) 입고장 상세 목록 ────────────────────────────────────
@router.get("/detail-list")
def get_detail_list(
    so_dt: str = Query(..., description="입고일 YYYY-MM-DD"),
    so_no: int = Query(..., description="입고번호"),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """입고장 1건의 상세 상품 목록 (live_yn='Y')."""
    try:
        so_dt_obj = _parse_so_dt(so_dt)
        data = fetch_sorder_detail_list(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"], so_dt_obj, so_no)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/detail-list 실패")
        raise HTTPException(status_code=500, detail=f"입고 상세 조회 오류: {e}") from e


# ── 6) 입고 상세 1건 취소 (soft delete) + 재고 역반영 ──────
@router.post("/cancel-detail")
def post_cancel_detail(
    payload: SoCancelPayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """상세 1건 live_yn='N' 처리 후 apply_stock_sorder 로 재고 역반영."""
    try:
        so_dt_obj = _parse_so_dt(payload.so_dt)
        h_id, s_id, shop_id, username = (
            ctx["h_id"], ctx["s_id"], ctx["shop_id"], ctx["username"],
        )
        result = cancel_sorder_detail(
            conn, h_id, s_id, shop_id, so_dt_obj, payload.so_no, payload.sog_no, username,
        )
        if result.get("code") != 0:
            raise HTTPException(status_code=500, detail=result.get("message", "취소 실패"))
        ret = apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt_obj, username)
        if ret != 0:
            raise HTTPException(status_code=500, detail="재고 역반영 실패")
        return {"code": 0, "message": "취소 완료"}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/cancel-detail 실패")
        raise HTTPException(status_code=500, detail=f"입고 취소 오류: {e}") from e


# ── 7) 입고장 삭제 (soft delete) + 재고 역반영 ─────────────
@router.post("/delete")
def post_delete(
    payload: SoDeletePayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """입고장 + 소속 상세 전체 live_yn='N' 처리 후 재고 역반영."""
    try:
        so_dt_obj = _parse_so_dt(payload.so_dt)
        h_id, s_id, shop_id, username = (
            ctx["h_id"], ctx["s_id"], ctx["shop_id"], ctx["username"],
        )
        result = delete_sorder(conn, h_id, s_id, shop_id, so_dt_obj, payload.so_no, username)
        if result.get("code") != 0:
            raise HTTPException(status_code=500, detail=result.get("message", "삭제 실패"))
        apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt_obj, username)
        return {"code": 0, "message": "삭제 완료"}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/delete 실패")
        raise HTTPException(status_code=500, detail=f"입고 삭제 오류: {e}") from e


# ── 8) 즐겨찾기 목록 ───────────────────────────────────────
@router.get("/bookmark/list")
def get_bookmark_list(
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """입고 즐겨찾기 전체 목록 (그룹·정렬순). 그룹/검색 필터는 클라이언트에서."""
    try:
        data = fetch_sorder_bookmark_list(conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"])
        return {"code": 0, "data": data}
    except Exception as e:
        logger.exception("[shop-direct] sorder/bookmark/list 실패")
        raise HTTPException(status_code=500, detail=f"즐겨찾기 조회 오류: {e}") from e


# ── 9) 즐겨찾기 등록 ───────────────────────────────────────
@router.post("/bookmark/add")
def post_bookmark_add(
    payload: BookmarkAddPayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """즐겨찾기 1건 등록. 이미 있으면 code=1(중복)."""
    try:
        gd_id = (payload.gd_id or "").strip()
        if not gd_id:
            raise HTTPException(status_code=400, detail="gd_id 가 없습니다.")
        result = add_sorder_bookmark(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"],
            gd_id, payload.sogb_main_no or 1, ctx["username"],
        )
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/bookmark/add 실패")
        raise HTTPException(status_code=500, detail=f"즐겨찾기 등록 오류: {e}") from e


# ── 10) 즐겨찾기 삭제/해제 ─────────────────────────────────
@router.post("/bookmark/remove")
def post_bookmark_remove(
    payload: BookmarkRemovePayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """즐겨찾기 삭제 — (sogb_main_no+sogb_no) 우선, 없으면 gd_id 기준 해제."""
    try:
        h_id, s_id, shop_id = ctx["h_id"], ctx["s_id"], ctx["shop_id"]
        if payload.sogb_main_no is not None and payload.sogb_no is not None:
            result = remove_sorder_bookmark(
                conn, h_id, s_id, shop_id, payload.sogb_main_no, payload.sogb_no,
            )
        elif payload.gd_id:
            result = remove_sorder_bookmark_by_gd(
                conn, h_id, s_id, shop_id, payload.gd_id,
            )
        else:
            raise HTTPException(status_code=400, detail="삭제 키(sogb_no 또는 gd_id)가 없습니다.")
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/bookmark/remove 실패")
        raise HTTPException(status_code=500, detail=f"즐겨찾기 삭제 오류: {e}") from e


# ── 11) 즐겨찾기 정렬 저장 ─────────────────────────────────
@router.post("/bookmark/reorder")
def post_bookmark_reorder(
    payload: BookmarkReorderPayload = Body(...),
    ctx: dict = Depends(verify_shop_token),
    conn: pyodbc.Connection = Depends(get_shop_db),
):
    """즐겨찾기 정렬(sort_no) 일괄 저장."""
    try:
        result = reorder_sorder_bookmark(
            conn, ctx["h_id"], ctx["s_id"], ctx["shop_id"],
            [it.dict() for it in payload.items], ctx["username"],
        )
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[shop-direct] sorder/bookmark/reorder 실패")
        raise HTTPException(status_code=500, detail=f"즐겨찾기 정렬 오류: {e}") from e
