"""
공지사항 등록/관리 – 라우터
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import Optional

from common_db import get_db
from bsnManagement.bbs_cret_db import (
    fetch_bbs_list,
    fetch_bbs_detail,
    increment_view_count,
    save_bbs,
    delete_bbs,
)

router = APIRouter(prefix="/api/bbs-cret", tags=["공지사항 등록"])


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


# ── 목록 조회 ──
@router.get("/list")
def get_list(
    request: Request,
    s_id:    str = Query("", description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    try:
        _get_username(request)
        h_id = _get_h_id(request)
        return fetch_bbs_list(conn, h_id, s_id, shop_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"목록 조회 오류: {e}") from e


# ── 상세 조회 ──
@router.get("/detail")
def get_detail(
    request: Request,
    bbs_dt:       str = Query(..., description="게시일"),
    bbs_no:       int = Query(..., description="게시번호"),
    bbs_reply_no: int = Query(0,   description="답글번호"),
    s_id:         str = Query("",  description="브랜드 ID"),
    shop_id:      str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    try:
        username = _get_username(request)
        h_id = _get_h_id(request)
        detail = fetch_bbs_detail(conn, h_id, bbs_dt, bbs_no, bbs_reply_no)
        if not detail:
            raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")
        # 작성자가 아닌 경우 조회수 증가
        if detail.get('cret_usrid') != username:
            increment_view_count(conn, h_id, s_id, shop_id, bbs_dt, bbs_no, bbs_reply_no)
            detail['bbs_view_cnt'] = detail.get('bbs_view_cnt', 0) + 1
        return detail
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상세 조회 오류: {e}") from e


# ── 저장 ──
class BbsSavePayload(BaseModel):
    bbs_nm:     str
    bbs_content: str
    bbs_pw_yn:  str = "N"
    bbs_pw:     str = ""
    popup_yn:   str = "N"
    bbs_fm_dt:  Optional[str] = None
    bbs_to_dt:  Optional[str] = None
    bbs_dt:     Optional[str] = None
    bbs_no:     Optional[int] = None


@router.post("/save")
def post_save(
    request: Request,
    payload: BbsSavePayload,
    s_id:    str = Query("", description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    try:
        username = _get_username(request)
        h_id = _get_h_id(request)
        result = save_bbs(conn, h_id, s_id, shop_id, payload.dict(), username)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 ──
@router.post("/delete")
def post_delete(
    request: Request,
    bbs_dt:  str = Query(..., description="게시일"),
    bbs_no:  int = Query(..., description="게시번호"),
    s_id:    str = Query("", description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    try:
        username = _get_username(request)
        h_id = _get_h_id(request)
        result = delete_bbs(conn, h_id, s_id, shop_id, bbs_dt, bbs_no, username)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
