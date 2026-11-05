"""
sys_master_cret_router.py  –  공용 기준표 등록 API (VAN 등록 · 카드사 등록)  [CCSFG 2026-11-04]
PB 원본: w_van_cret · w_card_info_cret / DB: sys_master_cret_db.py
  GET  /api/sys-master/{kind}/list?live_all=   kind = van | card
  POST /api/sys-master/{kind}/save             추가·수정·삭제
권한: PB open — 관리자 계정(ccu_st 'A', CC 포함)만, 그 외 '사용 권한이 없습니다.' (본사 구분 없는 센터 공용 표)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query, Request

from common_db import get_db, is_cc_user
from master_data.sys_master_cret_db import CFGS, fetch, save

router = APIRouter(prefix="/api/sys-master", tags=["공용 기준표 등록"])


def _session(request: Request, kind: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not (is_cc_user(session) or str(session.get("ccu_st") or "") == "A"):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")   # PB open 문구
    if kind not in CFGS:
        raise HTTPException(status_code=404, detail="없는 화면입니다.")
    return session


@router.get("/{kind}/list")
def get_list(request: Request, kind: str = Path(..., description="van | card"),
             live_all: bool = Query(True, description="전체조회 (끄면 사용 중만)"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, kind)
    try:
        return fetch(conn, kind, live_all)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/{kind}/save")
def post_save(request: Request, kind: str = Path(..., description="van | card"), body: dict = Body(...),
              conn: pyodbc.Connection = Depends(get_db)):
    """body: {rows[{_line, _new, _orig, 칸…}], deletes[{키…}]}"""
    session = _session(request, kind)
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save(conn, kind, session.get("username", ""), rows, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
