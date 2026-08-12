"""
상품분류 등록 - FastAPI 라우터
/api/goods-kind-cret 경로
대분류(higher) / 중분류(major) / 소분류(minor) CRUD + 다매장 분배
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.goods_kind_cret_db import (
    fetch_higher_list, fetch_major_list, fetch_minor_list,
    fetch_gdh_options, fetch_gdmj_options, fetch_shop_sel_list,
    save_higher, save_major, save_minor, distribute_to_shops,
    delete_kind,
)

router = APIRouter(prefix="/api/goods-kind-cret", tags=["상품분류등록"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 대분류 조회 ──
@router.get("/higher")
def get_higher_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    live_yn: str = Query("N", description="전체조회 Y/N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_higher_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"대분류 조회 오류: {e}") from e


# ── 중분류 조회 ──
@router.get("/major")
def get_major_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    live_yn: str = Query("N", description="전체조회 Y/N"),
    gdh_id:  str = Query("",  description="대분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_major_list(conn, h_id, s_id, shop_id, live_yn, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 조회 오류: {e}") from e


# ── 소분류 조회 ──
@router.get("/minor")
def get_minor_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    live_yn: str = Query("N", description="전체조회 Y/N"),
    gdmj_id: str = Query("",  description="중분류 ID (빈값=전체)"),
    bsn_yn:  str = Query("Y", description="판매만 Y/전체 N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id, shop_id, live_yn, gdmj_id, bsn_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 대분류 드롭다운 (중분류 탭 필터용) ──
@router.get("/gdh-options")
def get_gdh_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdh_options(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"대분류 옵션 조회 오류: {e}") from e


# ── 중분류 드롭다운 (소분류 탭 필터/셀렉트용) ──
@router.get("/gdmj-options")
def get_gdmj_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdh_id:  str = Query("",  description="대분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdmj_options(conn, h_id, s_id, shop_id, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 옵션 조회 오류: {e}") from e


# ── 매장 선택 목록 ──
@router.get("/shop-sel")
def get_shop_sel_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    b_id: str = Query("",  description="지사 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_sel_list(conn, h_id, s_id, b_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


# ── 상위분류 필수 검증 (중분류 → 대분류 / 소분류 → 중분류) ──
_PARENT_RULE = {
    'major': ('gdh_id',  '대분류', 'gdmj_nm'),
    'minor': ('gdmj_id', '중분류', 'gdmr_nm'),
}

def _check_parent(tab_type: str, rows: List[dict]):
    rule = _PARENT_RULE.get(tab_type)
    if not rule:
        return
    parent_key, parent_label, name_key = rule
    for r in rows or []:
        if not str(r.get(parent_key) or '').strip():
            nm = str(r.get(name_key) or '').strip() or '(이름없음)'
            raise HTTPException(status_code=400,
                                detail=f"[{nm}] 행의 {parent_label}을(를) 선택하세요.")


# ── 저장 ──
class KindSaveRequest(BaseModel):
    tab_type: str          # 'higher' | 'major' | 'minor'
    rows: List[dict]       # _status: 'new' | 'modified'

@router.post("/save")
def save_kind(
    request: Request,
    body: KindSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    _check_parent(body.tab_type, body.rows)
    try:
        if body.tab_type == 'higher':
            return save_higher(conn, h_id, s_id, shop_id, body.rows, username)
        elif body.tab_type == 'major':
            return save_major(conn, h_id, s_id, shop_id, body.rows, username)
        elif body.tab_type == 'minor':
            return save_minor(conn, h_id, s_id, shop_id, body.rows, username)
        else:
            raise HTTPException(status_code=400, detail=f"잘못된 tab_type: {body.tab_type}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 다매장 분배 ──
class DistributeRequest(BaseModel):
    tab_type: str              # 'higher' | 'major' | 'minor'
    target_shop_ids: List[str]
    rows: List[dict]           # flag='Y' 행만 분배

@router.post("/distribute")
def distribute_kind(
    request: Request,
    body: DistributeRequest,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.target_shop_ids:
        raise HTTPException(status_code=400, detail="대상 매장을 선택하세요.")
    if not body.rows:
        raise HTTPException(status_code=400, detail="분배할 데이터가 없습니다.")
    _check_parent(body.tab_type, body.rows)
    try:
        return distribute_to_shops(
            conn, h_id, s_id, body.target_shop_ids,
            body.tab_type, body.rows, username
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분배 오류: {e}") from e


# ── 삭제 ──
class KindDeleteRequest(BaseModel):
    tab_type: str   # 'higher' | 'major' | 'minor'
    id_value: str   # 삭제할 ID 값

@router.post("/delete")
def delete_kind_row(
    request: Request,
    body: KindDeleteRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.id_value:
        raise HTTPException(status_code=400, detail="삭제할 ID가 없습니다.")
    try:
        return delete_kind(conn, h_id, s_id, shop_id, body.tab_type, body.id_value)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
