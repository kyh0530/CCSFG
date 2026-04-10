"""매장 급여체계 설정 - FastAPI 라우터"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_env_cret_db import fetch_suser_env, save_suser_env

router = APIRouter(prefix="/api/suser-env", tags=["매장급여체계설정"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/get")
def get_suser_env(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장 급여체계 설정 조회 (1건)"""
    _get_username(request)
    try:
        return fetch_suser_env(conn, h_id, s_id, shop_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"급여체계 조회 오류: {e}") from e


@router.post("/save")
def post_suser_env_save(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장 급여체계 설정 저장 (MERGE)"""
    username = _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "")
        if not h_id or not s_id or not shop_id:
            raise HTTPException(status_code=400, detail="h_id, s_id, shop_id 필수")
        # 프론트에서 { h_id, s_id, shop_id, data: {SUE_xxx...} } 구조로 전송
        data = payload.get("data", payload)
        cnt = save_suser_env(conn, h_id, s_id, shop_id, data, username)
        return {"saved": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"급여체계 저장 오류: {e}") from e
