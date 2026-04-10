"""근태 기초정보 등록 (SUSER_WORK_SKD) - FastAPI 라우터"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_work_skd_cret_db import (
    fetch_work_skd_list, fetch_master_skd_list, save_work_skd, delete_work_skd,
)

router = APIRouter(prefix="/api/suser-work-skd", tags=["근태기초정보등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_work_skd_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """근태 기초정보 목록 조회"""
    _get_username(request)
    try:
        return fetch_work_skd_list(conn, h_id, s_id, shop_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"근태 기초정보 조회 오류: {e}") from e


@router.get("/master")
def get_master_skd_list(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """기본 마스터 (ALL/ALL/ALL) 근태 기초정보 조회 (불러오기용)"""
    _get_username(request)
    try:
        return fetch_master_skd_list(conn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"기본마스터 조회 오류: {e}") from e


@router.post("/save")
def post_work_skd_save(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """근태 기초정보 저장 (MERGE)"""
    username = _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "ALL")
        rows = payload.get("rows", [])
        if not h_id or not s_id:
            raise HTTPException(status_code=400, detail="h_id, s_id 필수")
        if not rows:
            raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
        cnt = save_work_skd(conn, h_id, s_id, shop_id, rows, username)
        return {"ok": True, "saved": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"근태 기초정보 저장 오류: {e}") from e


@router.post("/delete")
def post_work_skd_delete(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """근태 기초정보 삭제"""
    _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "ALL")
        suws_id = payload.get("suws_id", "")
        if not suws_id:
            raise HTTPException(status_code=400, detail="suws_id 필수")
        cnt = delete_work_skd(conn, h_id, s_id, shop_id, suws_id)
        return {"ok": True, "deleted": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"근태 기초정보 삭제 오류: {e}") from e
