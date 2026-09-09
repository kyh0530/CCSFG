"""
세트상품 등록 - FastAPI 라우터
/api/goods-add-fct 경로
세트/코스 구성 + 즐겨찾기 + 특상 소분류 관리
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.goods_add_fct_cret_db import (
    fetch_goods_all,
    fetch_spl_master, fetch_spl_detail, fetch_spl_minor_list,
    fetch_spl_minor_cret, sync_spl_gds_nm, save_spl_detail, delete_spl_detail,
    save_spl_minor, delete_spl_minor,
    fetch_spl_bookmark, fetch_spl_bookmark_titles,
    save_spl_bookmark, apply_bookmark_to_detail,
)

router = APIRouter(prefix="/api/goods-add-fct", tags=["세트상품등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 좌측 상품 목록 ──
@router.get("/goods-all")
def get_goods_all(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_all(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 목록 조회 오류: {e}") from e


# ── 세트 마스터 ──
@router.get("/spl/master")
def get_spl_master(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_spl_master(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세트상품 마스터 조회 오류: {e}") from e


# ── 세트 구성 상세 ──
@router.get("/spl/detail")
def get_spl_detail(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    live_yn: str = Query("Y",  description="사용여부 필터"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_spl_detail(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세트 구성 조회 오류: {e}") from e


# ── 세트 분류 드롭다운 ──
@router.get("/spl/minor-list")
def get_spl_minor_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_spl_minor_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세트 분류 조회 오류: {e}") from e


# ── 세트 구성 저장 ──
class SplDetailSaveRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gd_id: str
    rows: List[dict]

@router.post("/spl/detail/save")
def post_spl_detail_save(
    request: Request,
    body: SplDetailSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_spl_detail(conn, body.h_id, body.s_id, body.shop_id,
                               body.gd_id, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세트 구성 저장 오류: {e}") from e


# ── 세트 구성 삭제 ──
class SplDetailDeleteRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gd_id: str
    gds_ids: List[str]

@router.post("/spl/detail/delete")
def post_spl_detail_delete(
    request: Request,
    body: SplDetailDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return delete_spl_detail(conn, body.h_id, body.s_id, body.shop_id,
                                 body.gd_id, body.gds_ids, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세트 구성 삭제 오류: {e}") from e


# ── 세트 구성 상품명 일괄 갱신 ──
class SplSyncGdsNmRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str

@router.post("/spl/detail/sync-gds-nm")
def post_spl_sync_gds_nm(
    request: Request,
    body: SplSyncGdsNmRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    """세트 구성 상품명(gds_nm)을 상품 마스터(goods.gd_nm)로 일괄 맞춤 — 매장 전체 대상.

    상품등록에서 상품명을 바꿔도 세트 구성품 표시명은 등록 시점 값이 남아 있어,
    태블릿·CDPos 세트 화면과 PB 세트 주문서에 옛 이름이 계속 나오는 것을 정리한다.
    영수증 출력명(gds_prt_nm)은 보존한다.
    """
    username = _get_username(request)
    try:
        return sync_spl_gds_nm(conn, body.h_id, body.s_id, body.shop_id, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"구성 상품명 일괄 갱신 오류: {e}") from e


# ═══════════════════════════════════════════
# 특상 소분류 CRUD (rb_2 모드)
# ═══════════════════════════════════════════
@router.get("/spl/minor-cret")
def get_spl_minor_cret(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    live_yn: str = Query("Y",  description="사용여부 필터"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_spl_minor_cret(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"특상 소분류 조회 오류: {e}") from e


class SplMinorSaveRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    rows: List[dict]

@router.post("/spl/minor/save")
def post_spl_minor_save(
    request: Request,
    body: SplMinorSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_spl_minor(conn, body.h_id, body.s_id, body.shop_id,
                              body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"특상 소분류 저장 오류: {e}") from e


class SplMinorDeleteRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gdsmr_ids: List[str]

@router.post("/spl/minor/delete")
def post_spl_minor_delete(
    request: Request,
    body: SplMinorDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return delete_spl_minor(conn, body.h_id, body.s_id, body.shop_id,
                                body.gdsmr_ids)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"특상 소분류 삭제 오류: {e}") from e


# ═══════════════════════════════════════════
# 즐겨찾기
# ═══════════════════════════════════════════
@router.get("/spl/bookmark/titles")
def get_spl_bookmark_titles(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_spl_bookmark_titles(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"즐겨찾기 제목 조회 오류: {e}") from e


@router.get("/spl/bookmark")
def get_spl_bookmark(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdsb_no: int = Query(1,   description="북마크 번호 (1~10)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_spl_bookmark(conn, h_id, s_id, shop_id, gdsb_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"즐겨찾기 조회 오류: {e}") from e


class SplBookmarkSaveRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gdsb_no: int
    rows: List[dict]

@router.post("/spl/bookmark/save")
def post_spl_bookmark_save(
    request: Request,
    body: SplBookmarkSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_spl_bookmark(conn, body.h_id, body.s_id, body.shop_id,
                                 body.gdsb_no, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"즐겨찾기 저장 오류: {e}") from e


# ── 즐겨찾기 적용 (북마크 → 세트 구성에 복사) ──
class SplBookmarkApplyRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gd_id: str
    gdsb_no: int

@router.post("/spl/bookmark/apply")
def post_spl_bookmark_apply(
    request: Request,
    body: SplBookmarkApplyRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return apply_bookmark_to_detail(conn, body.h_id, body.s_id, body.shop_id,
                                        body.gd_id, body.gdsb_no, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"즐겨찾기 적용 오류: {e}") from e
