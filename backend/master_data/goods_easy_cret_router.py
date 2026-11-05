"""
상품 PLU 관리 - FastAPI 라우터
/api/goods-easy-cret 경로
타매장 PLU 복사(shop-sel / copy-preview / copy-execute) 포함
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Optional

from common_db import get_db
from master_data.goods_easy_cret_db import (
    fetch_minor_list, save_minor_settings, save_minor_sort,
    fetch_goods_plu_list, save_goods_plu, deactivate_goods_plu,
    fetch_transform_plu_list, save_transform_plu, delete_transform_plu,
    fetch_goods_master_list, add_transform_minor, delete_transform_minor,
    fetch_spacer_goods, ensure_spacer_goods,
    fetch_copy_shop_sel, preview_plu_copy, execute_plu_copy,
    fetch_pos_goods_minor, save_pos_goods_minor,
)

router = APIRouter(prefix="/api/goods-easy-cret", tags=["상품PLU관리"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 소분류 목록 조회 ──
@router.get("/minor-list")
def get_minor_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 소분류 설정 저장 (가로/세로/색상 등) ──
class MinorSettingsBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    flag: str
    gdmr_id: str
    settings: dict

@router.post("/minor-settings")
def post_minor_settings(
    request: Request,
    body: MinorSettingsBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_minor_settings(
            conn, body.h_id, body.s_id, body.shop_id,
            body.flag, body.gdmr_id, body.settings, username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 설정 저장 오류: {e}") from e


# ── 소분류 순서(sort_no) 일괄 저장 ──
class MinorSortItem(BaseModel):
    flag: str
    gdmr_id: str
    sort_no: int

class MinorSortBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    items: List[MinorSortItem]

@router.post("/minor-sort")
def post_minor_sort(
    request: Request,
    body: MinorSortBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_minor_sort(
            conn, body.h_id, body.s_id, body.shop_id,
            [i.dict() for i in body.items], username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 순서 저장 오류: {e}") from e


# ── 상품 PLU 목록 (일반 소분류) ──
@router.get("/goods-plu")
def get_goods_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmr_id: str = Query(..., description="소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_plu_list(conn, h_id, s_id, shop_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 PLU 조회 오류: {e}") from e


# ── 상품 PLU 저장 (순서/속성) ──
class GoodsPluSaveBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    items: list

@router.post("/goods-plu")
def post_goods_plu(
    request: Request,
    body: GoodsPluSaveBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_goods_plu(conn, body.h_id, body.s_id, body.shop_id, body.items, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 PLU 저장 오류: {e}") from e


# ── 상품 PLU 비활성화 ──
@router.delete("/goods-plu")
def del_goods_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gd_id:   str = Query(..., description="상품 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return deactivate_goods_plu(conn, h_id, s_id, shop_id, gd_id, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 PLU 삭제 오류: {e}") from e


# ── 공백상품 조회 ──
@router.get("/spacer-goods")
def get_spacer_goods(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        result = fetch_spacer_goods(conn, h_id, s_id, shop_id)
        if not result:
            raise HTTPException(status_code=404, detail="상품에 최소 1개 이상의 공백상품을 생성하세요.")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"공백상품 조회 오류: {e}") from e


@router.post("/spacer-goods/ensure")
def post_spacer_goods_ensure(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """[CCSFG 2026-10-29] 공백상품 찾고 없으면 SPC+3자리로 만들기 (PB w_goods_easy_cret_plu.wf_spc_gd_cret)"""
    from main import _get_current_session   # 순환 참조 방지
    from common_db import check_session_scope
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return ensure_spacer_goods(conn, h_id, s_id, shop_id, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"공백상품 만들기 오류: {e}") from e


# ── 변환상품 PLU 목록 ──
@router.get("/transform-plu")
def get_transform_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmr_id: str = Query(..., description="변환소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_transform_plu_list(conn, h_id, s_id, shop_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환PLU 조회 오류: {e}") from e


# ── 변환상품 PLU 저장 ──
class TransformPluSaveBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gdmr_id: str
    items: list

@router.post("/transform-plu")
def post_transform_plu(
    request: Request,
    body: TransformPluSaveBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_transform_plu(
            conn, body.h_id, body.s_id, body.shop_id,
            body.gdmr_id, body.items, username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환PLU 저장 오류: {e}") from e


# ── 변환상품 PLU 삭제 (실제 DELETE) ──
@router.delete("/transform-plu")
def del_transform_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmr_id: str = Query(..., description="변환소분류 ID"),
    gdt_no:  int = Query(..., description="변환상품 번호"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return delete_transform_plu(conn, h_id, s_id, shop_id, gdmr_id, gdt_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환PLU 삭제 오류: {e}") from e


# ── 상품 마스터 목록 (변환소분류에서 드래그 소스) ──
@router.get("/goods-master")
def get_goods_master(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_master_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 마스터 조회 오류: {e}") from e


# ── 변환소분류 신규 추가 ──
class AddTransformMinorBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gdtmr_nm: str

@router.post("/transform-minor")
def post_transform_minor(
    request: Request,
    body: AddTransformMinorBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return add_transform_minor(
            conn, body.h_id, body.s_id, body.shop_id, body.gdtmr_nm, username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환소분류 추가 오류: {e}") from e


# ── 변환소분류 삭제 (분류 + 하위 변환PLU 함께 삭제) ──
@router.delete("/transform-minor")
def del_transform_minor(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    gdtmr_id: str = Query(..., description="변환소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return delete_transform_minor(conn, h_id, s_id, shop_id, gdtmr_id, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환소분류 삭제 오류: {e}") from e


# ══════════════════════════════════════════════════════════════════════
# POS별 상품분류 노출 (POS_GOODS_MINOR) — 포스·태블릿·키오스크마다 보일 분류
# ══════════════════════════════════════════════════════════════════════

@router.get("/pos-goods-minor")
def get_pos_goods_minor(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    pos_id:  str = Query("",  description="POS ID (빈값=매장 전체 POS)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_pos_goods_minor(conn, h_id, s_id, shop_id, pos_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"POS별 분류 조회 오류: {e}") from e


class PosGoodsMinorSaveBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    b_id: str = ""
    pos_ids: List[str]      # 저장 범위 POS 전체 (체크 없는 POS 도 포함 → 기존 행 미사용 처리)
    items: List[dict]       # 체크된 셀만 [{pos_id, gdmr_id, sort_no}]

@router.post("/pos-goods-minor")
def post_pos_goods_minor(
    request: Request,
    body: PosGoodsMinorSaveBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_pos_goods_minor(
            conn, body.h_id, body.s_id, body.shop_id, body.b_id,
            body.pos_ids, body.items, username,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"POS별 분류 저장 오류: {e}") from e


# ══════════════════════════════════════════════════════════════════════
# 타매장 PLU 복사 (원본매장 → 받을매장)
# ══════════════════════════════════════════════════════════════════════

def _require_copy_permission(request: Request) -> str:
    """타매장 PLU 복사는 '다른 매장'의 상품·분류·PLU를 바꾸는 기능이라
    자기 매장만 쓰는 계정(ccu_st 'S' 매장 / 'U' 업로드전용)은 사용할 수 없다.
    화면에서도 버튼을 숨기지만, 서버에서도 한 번 더 막는다."""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if str(session.get("ccu_st") or "").strip().upper() in ("S", "U"):
        raise HTTPException(
            status_code=403,
            detail="매장 전용 계정은 타매장 PLU 복사를 사용할 수 없습니다.")
    return session.get("username", "")


# ── 복사 대화상자용 매장 목록 ──
@router.get("/shop-sel")
def get_copy_shop_sel(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    b_id: str = Query("", description="지사 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _require_copy_permission(request)
    try:
        return fetch_copy_shop_sel(conn, h_id, s_id, b_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


# ── 차이 비교 (미리보기 · DB 변경 없음) ──
@router.get("/copy-preview")
def get_copy_preview(
    request: Request,
    h_id:        str = Query(..., description="본사 ID"),
    s_id:        str = Query(..., description="브랜드 ID"),
    src_shop_id: str = Query(..., description="원본 매장 ID ('ALL'=본사 기준)"),
    dst_shop_id: str = Query(..., description="받을 매장 ID ('ALL' 불가)"),
    row_limit:   int = Query(2000, description="목록별 최대 표시 행수 (건수는 전체 집계)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _require_copy_permission(request)
    try:
        return preview_plu_copy(conn, h_id, s_id, src_shop_id, dst_shop_id, row_limit)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"PLU 복사 비교 오류: {e}") from e


# ── 복사 실행 ──
class PluCopyBody(BaseModel):
    h_id: str
    s_id: str
    src_shop_id: str
    dst_shop_id: str
    insert_goods: bool = True   # 받을매장에 없는 상품 새로 등록
    update_nm:    bool = True   # 상품명 원본에 맞추기
    update_uc:    bool = True   # 단가 원본에 맞추기
    update_disp:  bool = True   # 화면표시 속성(색·글자·순서·분류) 맞추기
    revive_live:  bool = True   # 받을매장에서 중지된 상품 다시 사용
    sync_kind:    bool = True   # 분류 만들기 + 소분류 화면설정 맞추기

@router.post("/copy-execute")
def post_copy_execute(
    request: Request,
    body: PluCopyBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _require_copy_permission(request)
    try:
        return execute_plu_copy(
            conn, body.h_id, body.s_id, body.src_shop_id, body.dst_shop_id, username,
            insert_goods=body.insert_goods, update_nm=body.update_nm,
            update_uc=body.update_uc, update_disp=body.update_disp,
            revive_live=body.revive_live, sync_kind=body.sync_kind,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"PLU 복사 실행 오류: {e}") from e
