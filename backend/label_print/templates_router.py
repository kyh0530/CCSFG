"""
라벨 인쇄 – 템플릿 조회 / 디자인 관리 FastAPI 라우터
경로: /api/label-print/templates/*
"""
from typing import Any, Dict, List, Optional

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from label_print.templates_db import (
    fetch_templates_for_user,
    fetch_designer_templates,
    save_template,
    delete_template,
)

router = APIRouter(prefix="/api/label-print", tags=["라벨인쇄-템플릿"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 매장 사용자용 템플릿 목록 ─────────────────────────
@router.get("/templates/list")
def get_templates_for_user(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID (ALL=본사 공통)"),
    category: str = Query("",  description="카테고리 필터 (선택)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_templates_for_user(conn, h_id, s_id, shop_id, category=category)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"템플릿 조회 오류: {e}") from e


# ══════════════════════════════════════════════════════
#  라벨 디자인 만들기 (LabelDesigner)
# ══════════════════════════════════════════════════════

class TemplateSavePayload(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    template_id:   Optional[int] = None      # 없으면 새로 만들기
    template_name: str
    category:      Optional[str] = "가격표"
    width_mm:      float
    height_mm:     float
    required_fields: List[Dict[str, Any]] = []   # 항상 출력할 요소
    optional_fields: List[Dict[str, Any]] = []   # 인쇄 탭에서 체크로 켜고 끄는 요소
    tags: Optional[str] = None
    memo: Optional[str] = None
    sort_no: Optional[int] = 100


class TemplateDeletePayload(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    template_id: int


@router.get("/templates/designer-list")
def get_designer_templates(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL=브랜드 공통)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """디자인 탭 좌측 목록. editable=True 인 것만 고칠 수 있다."""
    _get_username(request)
    try:
        return fetch_designer_templates(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"디자인 목록 조회 오류: {e}") from e


@router.post("/templates/save")
def post_save_template(
    request: Request,
    payload: TemplateSavePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_template(
            conn, username,
            payload.h_id, payload.s_id, payload.shop_id,
            payload.model_dump(),
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"디자인 저장 오류: {e}") from e


@router.post("/templates/delete")
def post_delete_template(
    request: Request,
    payload: TemplateDeletePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return delete_template(
            conn, username,
            payload.h_id, payload.s_id, payload.shop_id,
            payload.template_id,
        )
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"디자인 삭제 오류: {e}") from e
