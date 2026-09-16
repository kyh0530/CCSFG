"""POS 등록 - FastAPI 라우터"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.pos_cret_db import (
    fetch_pos_list, save_pos_list, delete_pos,
    fetch_shop_pos_preview, import_shop_pos,
)

router = APIRouter(prefix="/api/pos-cret", tags=["POS 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_pos_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query(...,   description="매장 ID"),
    live_yn: str = Query("Y",   description="'Y'=전체, 'N'=사용만"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_pos_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class SavePayload(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    b_id: str = ""
    rows: List[dict]


@router.post("/save")
def post_save(
    request: Request,
    payload: SavePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        cnt, assigned_ids = save_pos_list(
            conn, payload.h_id, payload.s_id, payload.shop_id,
            payload.b_id, payload.rows, username
        )
        return {"saved": cnt, "assigned_ids": assigned_ids}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class DeletePayload(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    pos_id: str


@router.post("/delete")
def post_delete(
    request: Request,
    payload: DeletePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        cnt = delete_pos(conn, payload.h_id, payload.s_id, payload.shop_id, payload.pos_id)
        return {"deleted": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e


# ══════════════════════════════════════════════════════════════════════
# 매장 POS 설정 가져오기
# ══════════════════════════════════════════════════════════════════════

@router.get("/shop-pos-preview")
def get_shop_pos_preview(
    request: Request,
    h_id:      str = Query(..., description="본사 ID"),
    s_id:      str = Query(..., description="브랜드 ID"),
    shop_id:   str = Query(..., description="매장 ID"),
    accdt_id:  str = Query("",  description="인증 아이디 (후보가 여럿일 때 지정)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_pos_preview(conn, h_id, s_id, shop_id, accdt_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 POS 조회 오류: {e}") from e


class ShopPosImportBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    b_id: str = ""
    accdt_id: str
    pos_ids: List[str]
    force: bool = False   # 매장코드가 다른 매장을 그래도 가져올 때

@router.post("/shop-pos-import")
def post_shop_pos_import(
    request: Request,
    body: ShopPosImportBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return import_shop_pos(conn, body.h_id, body.s_id, body.shop_id,
                               body.b_id, body.accdt_id, body.pos_ids, username,
                               body.force)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 POS 가져오기 오류: {e}") from e
