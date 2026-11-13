"""
department_entry_router.py  –  기안 관리 API  [CCSFG #42]
PB 원본: w_department_entry_cret / DB: department_entry_db.py
본사 단위 자료(매장 조건 없음) → 본사가 같아야 하고 매장 계정(S·U)은 열 수 없다(common_db.check_session_scope, 매장 'ALL')
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from business.department_entry_db import CRET_KINDS, PRINTS, VIEWS, fetch_codes, fetch_etax, fetch_list, fetch_month, fetch_print, fetch_view
from business.department_entry_req_db import DW_REQ, fetch_cfm, fetch_req, save as save_req, save_cfm, verify as verify_req
from business.department_fixed_db import fetch_fixed, fetch_pick, save as save_fixed, verify as verify_fixed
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


# ── 고정비 등록 탭 (4단계, PB tabpage_4) — 고정비등록(DEPARTMENT_FIXED) / 기안요청 고르기 창. 기안요청 저장은 /req/save (등록 방법 F) ──
@router.get("/fixed")
def get_fixed(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_fixed(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/fixed/pick")
def get_fixed_pick(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    """기안요청 고르기 창 — 사용·확정된 고정비 (PB w_department_entry_fix_rtv_pop)"""
    _session(request, h_id)
    try:
        return fetch_pick(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/fixed/verify")
def post_fixed_verify(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[고정비 등록검증] — {h_id, rows} → 검증하고 채운 줄 (저장은 하지 않음)"""
    h_id = str(body.get("h_id") or "")
    session = _session(request, h_id)
    try:
        return {"rows": verify_fixed(conn, h_id, list(body.get("rows") or []), session.get("username", ""))}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"검증 오류: {e}") from e


@router.post("/fixed/save")
def post_fixed_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[저장] — {h_id, rows: 새 줄(_new)·고친 줄} (서버가 다시 검증). 확정 칸은 기안 관리자만"""
    h_id = str(body.get("h_id") or "")
    session = _session(request, h_id)
    try:
        return save_fixed(conn, h_id, list(body.get("rows") or []), session.get("username", ""), is_dpte_admin(session))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 조회 탭 나머지 (5단계) — 보기 4가지 · 인쇄 양식 · 계산서번호 팝업 ──
@router.get("/view")
def get_view(request: Request, h_id: str = Query(..., description="본사 ID"),
             view: str = Query(..., description="list 기안 조회 / etax 계산서 조회 / ftp 증빙 조회 / bank 송금리스트"),
             fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="끝일"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    if view not in VIEWS:
        raise HTTPException(status_code=400, detail="보기 값 오류")
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_view(conn, h_id, view, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/print")
def get_print(request: Request, h_id: str = Query(..., description="본사 ID"),
              form: str = Query(..., description="list · corp 법인별 · trd 업체별 · all 법인+업체 · etax 계산서"),
              fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="끝일"),
              conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    if form not in PRINTS:
        raise HTTPException(status_code=400, detail="인쇄 양식 값 오류")
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_print(conn, h_id, form, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/etax")
def get_etax(request: Request, h_id: str = Query(..., description="본사 ID"), etax_no: int = Query(..., description="계산서번호"),
             conn: pyodbc.Connection = Depends(get_db)):
    _session(request, h_id)
    try:
        return fetch_etax(conn, h_id, etax_no)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
