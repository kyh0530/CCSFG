"""
print_form_event_router.py  –  영수증 이벤트 관리 API  [CCSFG 2026-11-05]
PB 원본: w_print_form_cret / DB: print_form_event_db.py
  GET  /api/print-form-event/list?h_id=&s_id=&shop_id=&live_all=   이벤트 문구('BE') + 위쪽 사용·기간(B2/-433)
  POST /api/print-form-event/save                                  문구 추가·수정·삭제 + 사용·기간
권한: 로그인 + 계정 범위(common_db.check_session_scope — 매장 계정은 자기 매장만). PB 는 권한 검사 없음
"""

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from master_data.print_form_event_db import fetch, save

router = APIRouter(prefix="/api/print-form-event", tags=["영수증 이벤트 관리"])


def _session(request: Request, h_id: str, s_id: str, shop_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id or s_id == "ALL":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (필수)"),
             shop_id: str = Query("ALL", description="매장 ID"), live_all: bool = Query(False, description="전체조회 (PB cbx_live, 처음 꺼짐)"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id, s_id, shop_id)
    try:
        return fetch(conn, h_id, s_id, shop_id, live_all, "BE", -433)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, shop_id, rows[{_line, _new, prtf_no, prtf_nm, live_yn, sort_no, prtf_nl_yn, prtf_dbl_yn, prtf_wdt_yn, prtf_hgt_yn}],
              deletes[prtf_no], header{live_yn, prtf_fm_dt, prtf_to_dt}}"""
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    shop_id = str(body.get("shop_id") or "ALL").strip() or "ALL"
    session = _session(request, h_id, s_id, shop_id)
    rows, deletes, header = body.get("rows") or [], body.get("deletes") or [], body.get("header")
    if not rows and not deletes and header is None:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save(conn, h_id, s_id, shop_id, session.get("username", ""), rows, deletes, header)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
