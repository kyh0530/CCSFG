"""
department_entry_router.py  –  기안 관리 API  [CCSFG #42]
PB 원본: w_department_entry_cret / DB: department_entry_db.py
본사 단위 자료(매장 조건 없음) → 본사가 같아야 하고 매장 계정(S·U)은 열 수 없다(common_db.check_session_scope, 매장 'ALL')
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from business.department_entry_db import CRET_KINDS, fetch_codes, fetch_list, fetch_month
from business.department_entry_req_db import DW_REQ, fetch_cfm, fetch_req, save as save_req, save_cfm, verify as verify_req
from common_db import check_session_scope, get_db, is_dpte_admin, is_epse_admin

router = APIRouter(prefix="/api/department-entry", tags=["기안 관리"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request, h_id: str) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    check_session_scope(session, h_id, (session.get("s_id") or "").strip(), "ALL")
    return session


@router.get("/codes")
def get_codes(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_codes(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"),
             fm_dt: str = Query(..., description="기안일 시작"), to_dt: str = Query(..., description="기안일 끝"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_list(conn, h_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/month")
def get_month(request: Request, h_id: str = Query(..., description="본사 ID"),
              fm_dt: str = Query(..., description="13개월 전 같은 날(기준 월 1일 - 12개월)"), to_dt: str = Query(..., description="기준 월 말일"),
              cfm_st: str = Query("A", description="회계팀검토 A 전체 / Y 확인 / N 대기"),
              kinds: str = Query("F,,S,E,O,L", description="등록 방법 (쉼표로) F 고정비 · 빈값 엑셀 · S 화면등록 · E 입출금 · O 수발주 · L 임대차"),
              usrid: str = Query("", description="기안요청자"),
              conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if cfm_st not in ("A", "Y", "N"):
        raise HTTPException(status_code=400, detail="회계팀검토 값 오류")
    ks = [k for k in kinds.split(",") if k in CRET_KINDS]
    try:
        return fetch_month(conn, h_id, fm_dt, to_dt, cfm_st, ks, usrid.strip())
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 기안 요청 탭 (2단계) ──
def _kind(kind: str) -> str:
    if kind not in DW_REQ:
        raise HTTPException(status_code=400, detail="구분 값 오류 (normal / expense)")
    return kind


@router.get("/req")
def get_req(request: Request, h_id: str = Query(..., description="본사 ID"),
            fm_dt: str = Query(..., description="기안일 시작"), to_dt: str = Query(..., description="기안일 끝"),
            kind: str = Query("normal", description="normal 일반 / expense 입출금(미검증)"),
            conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_req(conn, h_id, fm_dt, to_dt, _kind(kind))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/req/verify")
def post_req_verify(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[검증] — {h_id, kind, rows} → 검증하고 채운 줄 (저장은 하지 않음)"""
    h_id = str(body.get("h_id") or "")
    session = _session(request, h_id)
    try:
        return {"rows": verify_req(conn, h_id, _kind(str(body.get("kind") or "normal")), list(body.get("rows") or []),
                                   session.get("username", ""))}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"검증 오류: {e}") from e


@router.post("/req/save")
def post_req_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[저장] — {h_id, kind, rows: 새 줄(_new)·고친 줄} (서버가 다시 검증)"""
    h_id = str(body.get("h_id") or "")
    session = _session(request, h_id)
    try:
        return save_req(conn, h_id, _kind(str(body.get("kind") or "normal")), list(body.get("rows") or []),
                        session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 기안 확정 탭 (3단계) — 기안 관리자만 (PB open: sct.dpte_admin_yn <> 'Y' 이면 탭 끔) ──
def _admin(request: Request, h_id: str) -> dict:
    session = _session(request, h_id)
    if not is_dpte_admin(session):
        raise HTTPException(status_code=403, detail="기안 확정은 기안 관리자만 사용할 수 있습니다.")
    return session


@router.get("/cfm")
def get_cfm(request: Request, h_id: str = Query(..., description="본사 ID"),
            fm_dt: str = Query(..., description="기안일 시작"), to_dt: str = Query(..., description="기안일 끝"),
            conn: pyodbc.Connection = Depends(get_db)):
    _admin(request, h_id)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_cfm(conn, h_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/cfm/save")
def post_cfm_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """{h_id, rows: [{dpte_dt, dpte_no, dpte_cfm_yn, dpte_crg_yn, department_entry_etax_dt, _line}]} — 회계 = 입출금 관리자, 자금 = 기안 관리자"""
    h_id = str(body.get("h_id") or "")
    session = _admin(request, h_id)
    try:
        return save_cfm(conn, h_id, list(body.get("rows") or []), session.get("username", ""),
                        is_epse_admin(session), True)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
