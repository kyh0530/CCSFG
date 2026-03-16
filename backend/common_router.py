"""
common_router.py  –  공통 API 라우터
- 그리드 레이아웃 저장/조회/초기화
- [변경] Depends(get_db)로 DB 연결을 주입받아 요청 당 하나의 연결만 사용
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from common_db import get_db, fetch_grid_config, save_grid_config, delete_grid_config

router = APIRouter(prefix="/api/common", tags=["common"])


class GridConfigBody(BaseModel):
    menu_id: str
    grid_id: str
    config_json: str


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/grid-config")
def get_grid_config(
    request: Request,
    menu_id: str = Query(...),
    grid_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """사용자별 그리드 설정 조회"""
    username = _get_username(request)
    try:
        config = fetch_grid_config(conn, username, menu_id, grid_id)
        return {"config": config}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"그리드 설정 조회 오류: {e}") from e


@router.post("/grid-config")
def post_grid_config(
    request: Request,
    body: GridConfigBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    """사용자별 그리드 설정 저장"""
    username = _get_username(request)
    try:
        save_grid_config(conn, username, body.menu_id, body.grid_id, body.config_json)
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"그리드 설정 저장 오류: {e}") from e


@router.delete("/grid-config")
def del_grid_config(
    request: Request,
    menu_id: str = Query(...),
    grid_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """사용자별 그리드 설정 초기화"""
    username = _get_username(request)
    try:
        delete_grid_config(conn, username, menu_id, grid_id)
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"그리드 설정 삭제 오류: {e}") from e
