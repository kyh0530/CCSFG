"""
상품 등록 - FastAPI 라우터
/api/goods-cret 경로
분류 캐스케이딩: /gdh → /gdmj → /gdmr
"""
import pyodbc
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.goods_cret_db import (
    fetch_goods_list, fetch_shop_sel_list,
    fetch_gdh_list, fetch_gdmj_list, fetch_gdmr_list,
    fetch_gdspt_list, save_goods_to_shops,
    fetch_goods_by_barcode, delete_goods_with_bsn_check,
    reserve_gd_ids,
)

router = APIRouter(prefix="/api/goods-cret", tags=["상품등록"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 상품 목록 조회 ──
@router.get("/list")
def get_goods_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    bsn_yn:  str = Query("Y", description="판매만 Y/전체 N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_list(conn, h_id, s_id, shop_id, bsn_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 조회 오류: {e}") from e


# ── 바코드로 기존 상품 조회 (모바일 스캔용) ──
@router.get("/by-barcode")
def get_goods_by_barcode(
    request: Request,
    h_id:       str = Query(..., description="본사 ID"),
    s_id:       str = Query(..., description="브랜드 ID"),
    shop_id:    str = Query(..., description="매장 ID"),
    gd_barcode: str = Query(..., description="바코드"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_by_barcode(conn, h_id, s_id, shop_id, gd_barcode)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"바코드 조회 오류: {e}") from e


# ── 매장 선택 패널 목록 ──
@router.get("/shop-sel")
def get_shop_sel_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_sel_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 조회 오류: {e}") from e


# ── 대분류 드롭다운 (goods_higher) ──
@router.get("/gdh")
def get_gdh_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdh_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"대분류 조회 오류: {e}") from e


# ── 중분류 드롭다운 (goods_major) ──
@router.get("/gdmj")
def get_gdmj_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdh_id:  str = Query("",  description="대분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdmj_list(conn, h_id, s_id, shop_id, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 조회 오류: {e}") from e


# ── 소분류 드롭다운 (goods_minor) ──
@router.get("/gdmr")
def get_gdmr_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmj_id: str = Query("",  description="중분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdmr_list(conn, h_id, s_id, shop_id, gdmj_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 상품 유형 드롭다운 ──
@router.get("/gdspt")
def get_gdspt_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdspt_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품유형 조회 오류: {e}") from e


# ── 신규 상품 ID 사전 채번 ──
# 저장 전에 화면이 신규 행의 gd_id를 미리 받아 채워 넣기 위한 엔드포인트.
# 저장 도중 채번하면 응답을 못 받았을 때(타임아웃 등) 재시도에서 다른 번호가 부여돼
# 같은 상품이 두 번 등록된다. 번호를 먼저 확정하면 몇 번을 다시 저장해도 결과가 같다.
class ReserveIdsRequest(BaseModel):
    h_id: str
    s_id: str
    count: int

@router.post("/reserve-ids")
def reserve_ids(
    request: Request,
    body: ReserveIdsRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not body.h_id or not body.s_id:
        raise HTTPException(status_code=400, detail="h_id, s_id가 필요합니다.")
    if body.count <= 0:
        return {"gd_ids": []}
    if body.count > 20000:
        raise HTTPException(status_code=400, detail="한 번에 채번할 수 있는 상품은 20,000건까지입니다.")
    try:
        return reserve_gd_ids(conn, body.h_id, body.s_id, body.count)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve)) from ve
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 ID 채번 오류: {e}") from e


# ── 상품 저장 ──
class GoodsSaveRequest(BaseModel):
    target_shop_ids: List[str]
    goods_rows: List[dict]

# AI 다국어 번역 컬럼 — 사용자가 손으로 고쳐 저장하면 AI 수정 피드백으로 남긴다
_AI_TRANS_COLS = {'gd_eng_nm', 'gd_chn_nm', 'gd_jpn_nm', 'gd_desc_eng', 'gd_desc_chn', 'gd_desc_jpn'}


def _queue_ai_feedback(request: Request, background: BackgroundTasks, h_id: str, s_id: str, rows: list):
    """번역 컬럼을 고친 행(_chg)이 있으면 저장 응답을 보낸 뒤 AI 수정 피드백을 기록한다.

    · 그 브랜드는 다음 번역부터 고친 값을 재사용하고(브랜드 캐시), 프롬프트 버전별 수정률 통계에 쓰인다.
    · 공통 DB(MariaDB) 장애·미설치여도 저장에는 아무 영향이 없다 (응답 뒤 실행 + 예외 무시).
    """
    edited = [r for r in rows if set(r.get('_chg') or []) & _AI_TRANS_COLS]
    if not edited:
        return
    try:
        from main import _get_current_session   # 순환 참조 방지
        session = dict(_get_current_session(request) or {})
    except Exception:
        return

    def run():
        try:
            from ai.core.ai_scope import resolve_center
            from ai.translate.ai_translate_core import capture_goods_edits
            capture_goods_edits(session, resolve_center(session), h_id, s_id, edited)
        except Exception:
            pass

    background.add_task(run)


@router.post("/save")
def save_goods(
    request: Request,
    body: GoodsSaveRequest,
    background: BackgroundTasks,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    h_id = body.goods_rows[0].get('h_id', '') if body.goods_rows else ''
    s_id = body.goods_rows[0].get('s_id', '') if body.goods_rows else ''

    if not h_id or not s_id:
        raise HTTPException(status_code=400, detail="h_id, s_id가 필요합니다.")
    if not body.target_shop_ids:
        raise HTTPException(status_code=400, detail="대상 매장을 선택하세요.")
    if not body.goods_rows:
        raise HTTPException(status_code=400, detail="저장할 상품이 없습니다.")

    try:
        result = save_goods_to_shops(conn, h_id, s_id, body.target_shop_ids, body.goods_rows, username)
        _queue_ai_feedback(request, background, h_id, s_id, body.goods_rows)
        return result
    except ValueError as ve:
        # 바코드 중복 등 검증 실패는 400으로 사용자에게 그대로 전달 (저장 전에 걸러짐)
        raise HTTPException(status_code=400, detail=str(ve)) from ve
    except Exception as e:
        # 저장은 청크 단위로 커밋되므로 일부는 이미 저장돼 있을 수 있다.
        # 다만 같은 내용으로 다시 저장하면 중복 없이 이어지므로(멱등) 그 점을 안내한다.
        raise HTTPException(
            status_code=500,
            detail=f"저장 오류: {e} — 일부는 저장되었을 수 있습니다. "
                   f"같은 내용으로 다시 저장하면 중복 없이 이어집니다.") from e


# ── 유통형 상품 삭제 (bsn_gd 최근 1년 판매 이력 확인 후 DELETE 또는 live_yn='N') ──
class GoodsDeleteRetailRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gd_ids: List[str]

@router.post("/delete-retail")
def delete_goods_retail(
    request: Request,
    body: GoodsDeleteRetailRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.h_id or not body.s_id or not body.shop_id:
        raise HTTPException(status_code=400, detail="h_id, s_id, shop_id가 필요합니다.")
    if not body.gd_ids:
        raise HTTPException(status_code=400, detail="삭제할 상품이 없습니다.")
    try:
        return delete_goods_with_bsn_check(conn, body.h_id, body.s_id, body.shop_id,
                                           body.gd_ids, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
