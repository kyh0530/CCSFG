"""
sys_master_cret_router.py  –  공용 기준표 등록 API (VAN 등록 · 카드사 등록)  [CCSFG 2026-11-04]
PB 원본: w_van_cret · w_card_info_cret / DB: sys_master_cret_db.py
  GET  /api/sys-master/{kind}/list?live_all=   kind = van | card
  POST /api/sys-master/{kind}/save             추가·수정·삭제
권한: PB open — 관리자 계정(ccu_st 'A', CC 포함)만, 그 외 '사용 권한이 없습니다.' (본사 구분 없는 센터 공용 표)
[2026-11-18] kind = printer | cardreader (프린터 장치 등록 · MSR 장치 등록): 본사 공용 — h_id 만 받아 (h_id, 'ALL', 'ALL') 로 조회·저장
  (사용자 결정 — 장치 등록은 매장이 필요 없음). PB 창에 권한 검사가 없어 관리자 제한 없이, 다른 본사만 막음(CC 계정은 전 본사)
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query, Request

from common_db import get_db, is_cc_user
from master_data.sys_master_cret_db import CFGS, SHOP_KINDS, fetch, hq_scope, save

router = APIRouter(prefix="/api/sys-master", tags=["공용 기준표 등록"])


def _session(request: Request, kind: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if kind in SHOP_KINDS:
        return session
    if not (is_cc_user(session) or str(session.get("ccu_st") or "") == "A"):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")   # PB open 문구
    if kind not in CFGS:
        raise HTTPException(status_code=404, detail="없는 화면입니다.")
    return session


def _scope(session: dict, kind: str, h_id: str):
    """본사 공용 장치 표만 — 본사 확인 (자기 본사만, CC 계정은 전 본사)"""
    if kind not in SHOP_KINDS:
        return None
    h_id = (h_id or session.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    u_hid = (session.get("h_id") or "").strip()
    if not is_cc_user(session) and u_hid and u_hid != h_id:
        raise HTTPException(status_code=403, detail="본사 권한이 없습니다.")
    return hq_scope(h_id)


@router.get("/{kind}/list")
def get_list(request: Request, kind: str = Path(..., description="van | card | printer | cardreader"),
             live_all: bool = Query(True, description="전체조회 (끄면 사용 중만)"),
             h_id: str = Query("", description="본사 ID (printer·cardreader — 비면 로그인 본사)"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request, kind)
    scope = _scope(session, kind, h_id)
    try:
        return fetch(conn, kind, live_all, scope)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/{kind}/save")
def post_save(request: Request, kind: str = Path(..., description="van | card | printer | cardreader"), body: dict = Body(...),
              conn: pyodbc.Connection = Depends(get_db)):
    """body: {rows[{_line, _new, _orig, 칸…}], deletes[{키…}], (printer·cardreader) h_id}"""
    session = _session(request, kind)
    scope = _scope(session, kind, str(body.get("h_id") or ""))
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save(conn, kind, session.get("username", ""), rows, deletes, scope)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
