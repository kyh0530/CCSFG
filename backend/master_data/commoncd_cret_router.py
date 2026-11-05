"""
commoncd_cret_router.py  –  공통코드 등록 API  [CCSFG 2026-11-04]
PB 원본: w_commoncd_cret / DB: commoncd_cret_db.py
  GET  /api/commoncd/codes?h_id=&s_id=     공통코드 (COMMON)
  GET  /api/commoncd/patterns?h_id=        공통코드 유형 (COMMON_PATTERN)
  POST /api/commoncd/codes/save            공통코드 추가·수정·삭제
  POST /api/commoncd/patterns/save         공통코드 유형 추가·수정
권한: PB open — 관리자 계정(ccu_st 'A', CC 포함)만, 그 외 '사용 권한이 없습니다.'
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from master_data.commoncd_cret_db import CODE, PATTERN, fetch_codes, fetch_patterns, save

router = APIRouter(prefix="/api/commoncd", tags=["공통코드 등록"])


def _session(request: Request, h_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not (is_cc_user(session) or str(session.get("ccu_st") or "") == "A"):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")   # PB open 문구
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403) — 웹은 조회도 본사 필수(본사 비면 전 본사)
    check_session_scope(session, h_id, "", "ALL")
    return session


@router.get("/codes")
def get_codes(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (비우면 전체)"),
              conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_codes(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/patterns")
def get_patterns(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_patterns(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


def _save(request: Request, body: dict, conn, cfg):
    h_id = str(body.get("h_id") or "").strip()
    session = _session(request, h_id)
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if cfg is PATTERN and deletes:
        raise HTTPException(status_code=400, detail="공통코드 유형은 삭제할 수 없습니다.")   # PB ue_delete 는 공통코드 탭만
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")
    try:
        return save(conn, cfg, h_id, session.get("username", ""), rows, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/codes/save")
def post_codes(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows[{_line, _new, _orig, 칸…}], deletes[{s_id, shop_id, cmnm_id, cmn_id, cmnp_id}]}"""
    return _save(request, body, conn, CODE)


@router.post("/patterns/save")
def post_patterns(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows[{_line, _new, _orig, 칸…}]}"""
    return _save(request, body, conn, PATTERN)
