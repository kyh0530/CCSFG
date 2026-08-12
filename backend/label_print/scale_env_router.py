"""
저울 바코드 환경설정 – FastAPI 라우터.
경로: /api/scale-env/*
기반 테이블: ID_ENV (IDE_ST = 'G')
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import Optional

from common_db import get_db
from label_print.scale_env_db import fetch_scale_env, save_scale_env

router = APIRouter(prefix="/api/scale-env", tags=["저울바코드"])


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


class ScaleEnvPayload(BaseModel):
    h_id: str
    s_id: str
    b_id: Optional[str] = ""
    shop_id: str
    # 자릿수 (1-based 시작/종료 위치)
    IDE_FM_ID: int = 0
    IDE_TO_ID: int = 0
    IDE_FM_AMT: int = 0
    IDE_TO_AMT: int = 0
    IDE_FM_UC: int = 0
    IDE_TO_UC: int = 0
    IDE_FM_QTY: int = 0
    IDE_TO_QTY: int = 0
    IDE_FM_EXPIRY: int = 0
    IDE_TO_EXPIRY: int = 0
    # 저울 PRE-FIX
    IDE_PRE_FIX: str = ""
    IDE_FM_PRE_FIX: int = 1
    # 바코드 전체 자릿수 (0 = 길이 검사 안 함)
    IDE_CP: int = 0
    # 관리 예외 바코드 (';' 구분)
    IDE_AVB_ID: str = ""
    LIVE_YN: str = "Y"
    MEMO: Optional[str] = None


@router.get("/get")
def get_scale_env(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL=본사/브랜드 공통)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """저울 바코드 설정 1건 조회. 없으면 null 반환."""
    _get_username(request)
    try:
        return fetch_scale_env(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저울 바코드 설정 조회 오류: {e}") from e


@router.post("/save")
def post_save_scale_env(
    request: Request,
    payload: ScaleEnvPayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    """저울 바코드 설정 UPSERT 후 저장된 최종 값 반환."""
    user = _get_username(request)
    data = payload.model_dump(exclude={"h_id", "s_id", "b_id", "shop_id"})
    try:
        return save_scale_env(
            conn,
            payload.h_id, payload.s_id, payload.b_id or "", payload.shop_id,
            data, user,
        )
    except ValueError as e:
        # 자릿수 검증 실패 — 사용자 입력 오류
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저울 바코드 설정 저장 오류: {e}") from e
