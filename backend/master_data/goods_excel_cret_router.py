"""
상품 엑셀 등록 - FastAPI 라우터
/api/goods-excel-cret 경로
h_id: 세션, s_id: 파라미터, shop_id: 엑셀 행별 (ALL=본사상품)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from master_data.goods_excel_cret_db import (
    bulk_save_goods, fetch_existing_gd_ids_grouped, validate_s_id,
)

router = APIRouter(prefix="/api/goods-excel-cret", tags=["상품엑셀 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _get_h_id(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("h_id", "")


# ── 기존 상품 ID 목록 조회 (shop_id별 그룹) ──
@router.get("/existing-ids")
def get_existing_ids(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """기존 상품 ID 목록 (프론트 신규/수정 판별용)
    반환: { "ALL": ["C00001", ...], "001": [...] }"""
    _get_username(request)
    try:
        return fetch_existing_gd_ids_grouped(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 엑셀 데이터 일괄 저장 ──
class ExcelSaveBody(BaseModel):
    s_id: str
    rows: list[dict]
    h_id: str = ""
    # 화면이 대량 데이터를 나눠 보낼 때의 시작 행 번호(0-base).
    # 오류 메시지의 '몇 행'을 엑셀 실제 행 번호와 맞추는 용도.
    row_offset: int = 0


@router.post("/save")
def save_excel_goods(
    body: ExcelSaveBody,
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """엑셀 데이터 일괄 저장 (각 행의 SHOP_ID별 처리, ALL=본사상품)"""
    try:
        username = _get_username(request)
        # 본사 ID: 프론트(툴바 선택)값 우선, 없으면 세션 (마스터 계정은 세션 h_id 없음)
        h_id = (body.h_id or "").strip() or _get_h_id(request)
        if not h_id:
            raise HTTPException(status_code=400, detail="본사 ID가 설정되지 않았습니다.")
        if not body.s_id:
            raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
        if not body.rows:
            raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")

        # 브랜드 유효성 검증
        if not validate_s_id(conn, h_id, body.s_id):
            raise HTTPException(status_code=400, detail=f"브랜드 코드 '{body.s_id}'가 존재하지 않습니다.")

        result = bulk_save_goods(conn, h_id, body.s_id, body.rows, username, body.row_offset)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
