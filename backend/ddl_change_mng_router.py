"""
DB 변경관리(DDL 등록) - FastAPI 라우터
/api/ddl-change-mng 경로
[CCSFG 2026-11-19] 주인 계정(common_db.is_cc_owner — 아이디 CC·CCSFG·CUBE) 전용 — 화면 버튼(Mdi.jsx ccMasterButtons, isCcOwner)과 같은 판별.
전에는 CC 계정 종류(master/date_pw/admin/bixdev) 전부였다 → CUBE(일반 CC 사용자)는 버튼이 보여도 403, CC2·CCAK 는 버튼 없이도 통과하던 어긋남을 맞춤.
DDL 원문이 민감 정보라 API 단에서도 이중으로 막는다.
"""
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

import ddl_change_mng_db as db

router = APIRouter(prefix="/api/ddl-change-mng", tags=["DB 변경관리(DDL)"])

from common_db import is_cc_owner  # [CCSFG] 주인 계정 판별 공통 (CLAUDE.md §27)


def _require_cc_master(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="아이디 CC·CCSFG·CUBE 계정만 쓸 수 있습니다.")
    return session.get("username", "")


@router.get("/list")
def get_list(request: Request, status: str = Query("", description="DRAFT/APPROVED/REJECTED (빈값=전체)")):
    _require_cc_master(request)
    try:
        return db.fetch_list(status)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/detail")
def get_detail(request: Request, seq: int = Query(..., description="요청 SEQ")):
    _require_cc_master(request)
    try:
        detail = db.fetch_detail(seq)
        if detail is None:
            raise HTTPException(status_code=404, detail="존재하지 않는 요청입니다.")
        return detail
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/servers")
def get_servers(request: Request):
    _require_cc_master(request)
    try:
        return db.list_servers()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"서버 목록 조회 오류: {e}") from e


class SaveBody(BaseModel):
    seq: Optional[int] = None
    title: str
    target_table: Optional[str] = ""
    ddl_sql: str
    rollback_sql: Optional[str] = ""
    reason: Optional[str] = ""


@router.post("/save")
def post_save(body: SaveBody, request: Request):
    username = _require_cc_master(request)
    if not body.title.strip():
        raise HTTPException(status_code=400, detail="제목을 입력하세요.")
    if not body.ddl_sql.strip():
        raise HTTPException(status_code=400, detail="DDL SQL을 입력하세요.")
    data = {
        "title": body.title.strip(),
        "target_table": (body.target_table or "").strip(),
        "ddl_sql": body.ddl_sql,
        "rollback_sql": body.rollback_sql or "",
        "reason": body.reason or "",
    }
    try:
        if body.seq:
            return db.update_request(body.seq, data, username)
        seq = db.create_request(data, username)
        return {"seq": seq, "created": True}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class SeqBody(BaseModel):
    seq: int


@router.post("/approve")
def post_approve(body: SeqBody, request: Request):
    username = _require_cc_master(request)
    try:
        return db.change_status(body.seq, "APPROVED", username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"승인 처리 오류: {e}") from e


@router.post("/reject")
def post_reject(body: SeqBody, request: Request):
    username = _require_cc_master(request)
    try:
        return db.change_status(body.seq, "REJECTED", username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"반려 처리 오류: {e}") from e


class ApplyBody(BaseModel):
    seq: int
    cc_ids: List[str]


@router.post("/apply")
def post_apply(body: ApplyBody, request: Request):
    username = _require_cc_master(request)
    try:
        return db.apply_to_servers(body.seq, body.cc_ids, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"적용 오류: {e}") from e
