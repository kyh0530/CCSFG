"""
테이블 등록 - FastAPI 라우터
/api/stable-cret 경로
매장 고유 데이터 → 분배 기능 없음
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.stable_cret_db import (
    fetch_list, fetch_stbmr_options,
    save_list, delete_stable,
    bind_qr_code, unbind_qr_code,
)

router = APIRouter(prefix="/api/stable-cret", tags=["테이블등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 목록 조회 ──
@router.get("/list")
def get_list(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    live_yn:  str = Query("N",  description="전체조회 N / 활성만 Y"),
    stbmr_id: str = Query("",   description="분류 ID (빈값=전체)"),
    hide_space: str = Query("N", description="Y=공백 칸(stb_dp_spc_yn='Y', 배치도용 빈칸) 제외"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_list(conn, h_id, s_id, shop_id, live_yn, stbmr_id, hide_space)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 분류 드롭다운 ──
@router.get("/stbmr-options")
def get_stbmr_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_stbmr_options(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 옵션 조회 오류: {e}") from e


# ── 저장 ──
class StableSaveRequest(BaseModel):
    rows: List[dict]


@router.post("/save")
def save(
    request: Request,
    body: StableSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_list(conn, h_id, s_id, shop_id, body.rows, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 ──
class StableDeleteRequest(BaseModel):
    stb_id: str


@router.post("/delete")
def delete(
    request: Request,
    body: StableDeleteRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not body.stb_id:
        raise HTTPException(status_code=400, detail="삭제할 ID가 없습니다.")
    try:
        return delete_stable(conn, h_id, s_id, shop_id, body.stb_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e


# ── 사전제작 QR 카드 바인딩 / 해제 (모바일 [테이블 QR카드 등록] 화면) ──
# 저장은 전용 엔드포인트로만 한다. /save 에 컬럼을 넣으면 PC 화면에서
# 테이블명만 고쳐 저장해도 카드 연결이 지워지기 때문이다.

class StableQrBindRequest(BaseModel):
    stb_id:  str
    qr_code: str      # 스캔한 URL 전체 또는 코드. 서버가 정규화·검증한다.


class StableQrUnbindRequest(BaseModel):
    stb_id: str


@router.post("/qr-bind")
def qr_bind(
    request: Request,
    body: StableQrBindRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """QR 카드를 테이블에 연결. 다른 테이블에 붙어 있던 카드면 그쪽을 먼저 해제한다."""
    username = _get_username(request)
    if not body.stb_id:
        raise HTTPException(status_code=400, detail="테이블 ID가 없습니다.")
    try:
        return bind_qr_code(conn, h_id, s_id, shop_id, body.stb_id,
                            body.qr_code, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"QR 카드 연결 오류: {e}") from e


@router.post("/qr-unbind")
def qr_unbind(
    request: Request,
    body: StableQrUnbindRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """테이블에 붙은 QR 카드 연결 해제."""
    username = _get_username(request)
    if not body.stb_id:
        raise HTTPException(status_code=400, detail="테이블 ID가 없습니다.")
    try:
        return unbind_qr_code(conn, h_id, s_id, shop_id, body.stb_id, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"QR 카드 해제 오류: {e}") from e
