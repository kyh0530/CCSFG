"""
client_error_router.py  -  [CCSFG 2026-12-03] 화면 오류 자동 기록 API (DB: client_error_db.py — 서버 파일)
  POST /api/client-error/log  : 로그인한 화면이 오류를 보냄 (종류·화면·내용·스택). 반복·과다는 조용히 무시
  GET  /api/client-error/list : 주인 계정(CC·CCSFG·CUBE, common_db.is_cc_owner)만 — 개발 이력 화면 [오류 기록] 탭
"""

from fastapi import APIRouter, Body, HTTPException, Query, Request

import client_error_db as db
from common_db import is_cc_owner

router = APIRouter(prefix="/api/client-error", tags=["화면 오류 기록"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.post("/log")
def post_log(request: Request, body: dict = Body(...)):
    session = _session(request)
    try:
        ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else "")
        return {"saved": db.write(session, body or {}, ip)}
    except Exception:   # 기록 실패가 화면을 막으면 안 된다
        return {"saved": False}


@router.get("/list")
def get_list(request: Request, limit: int = Query(500, ge=1, le=3000), kw: str = Query(""), days: int = Query(30, ge=0, le=365)):
    session = _session(request)
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="아이디 CC·CCSFG 계정만 볼 수 있습니다.")
    try:
        return db.read(limit, kw, days)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"오류 기록을 읽지 못했습니다: {e}") from e
