"""
sua_cret_router.py  –  일용직 관리 API  [CCSFG 2026-10-26]
PB 원본: w_sua_cret / DB: sua_cret_db.py
  GET  /api/sua-cret/tab?tab=reg|arbeit|work|dps|anum|sum|excel
  GET  /api/sua-cret/minor            근무구분 목록
  POST /api/sua-cret/reg/save         일용직 등록 저장 (1단계)
권한: 로그인 + 계정 범위(common_db.check_session_scope). 출금 확인·이체 확인 탭은 PB 처럼 관리자 A·대리점 P·본사 H(+CC 계정)만.
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from suser_work.sua_cret_db import ADMIN_TABS, DW, fetch_minor, fetch_tab, save_reg

router = APIRouter(prefix="/api/sua-cret", tags=["일용직 관리"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/tab")
def get_tab(request: Request, tab: str = Query(..., description="reg·arbeit·work·dps·anum·sum·excel"),
            h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
            fm_dt: str = Query(""), to_dt: str = Query(""),
            dps_yn: str = Query("N", description="이체 확인 '출금일' 체크 Y/N"), dps_dt: str = Query(""),
            conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if tab not in DW:
        raise HTTPException(status_code=400, detail="탭 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    if tab in ADMIN_TABS and not (is_cc_user(session) or session.get("ccu_st") in ("A", "P", "H")):
        raise HTTPException(status_code=403, detail="이 탭은 관리자·대리점·본사 계정만 쓸 수 있습니다.")
    if tab != "reg":
        for v in (fm_dt, to_dt):
            if not _DT.fullmatch(v or ""):
                raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if dps_dt and not _DT.fullmatch(dps_dt):
        raise HTTPException(status_code=400, detail="출금일 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_tab(conn, tab, h_id, s_id or "", shop_id or "ALL", fm_dt, to_dt,
                         "Y" if dps_yn == "Y" else "N", dps_dt or None)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/minor")
def get_minor(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query("ALL"),
              conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_minor(conn, h_id, s_id, shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/reg/save")
def post_reg_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, rows}"""
    session = _session(request)
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    try:
        return save_reg(conn, h_id, session.get("username", ""), rows, lambda h, s, shop: check_session_scope(session, h, s, shop))
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ═════════ 2단계 (2026-10-26) ═════════
from suser_work.sua_cret_db import receive_work, save_anum, save_arbeit, save_dps, save_excel, settle  # noqa: E402


def _is_admin(session) -> bool:
    return is_cc_user(session) or session.get("ccu_st") in ("A", "P", "H")


def _post(request: Request, body: dict, admin: bool = False):
    session = _session(request)
    if admin and not _is_admin(session):
        raise HTTPException(status_code=403, detail="이 기능은 관리자·대리점·본사 계정만 쓸 수 있습니다.")
    h_id = str(body.get("h_id") or "").strip()
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    return session, h_id


def _call(fn, *a):
    try:
        return fn(*a)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


def _rows(body: dict) -> list:
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    return rows


@router.post("/dps/save")
def post_dps_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """출금 확인 저장 — PB: 관리자·대리점·본사만 탭 사용"""
    session, h_id = _post(request, body, admin=True)
    return _call(save_dps, conn, h_id, session.get("username", ""), _rows(body), lambda h, s, sh: check_session_scope(session, h, s, sh))


@router.post("/anum/save")
def post_anum_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    session, h_id = _post(request, body, admin=True)
    return _call(save_anum, conn, h_id, session.get("username", ""), _rows(body), lambda h, s, sh: check_session_scope(session, h, s, sh))


@router.post("/anum/settle")
def post_anum_settle(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[입금 정산] body: {h_id, s_id, shop_id, fm_dt, to_dt, dps_dt, keys, apply}"""
    session, h_id = _post(request, body, admin=True)
    s_id, shop_id = str(body.get("s_id") or ""), str(body.get("shop_id") or "ALL")
    fm_dt, to_dt, dps_dt = (str(body.get(k) or "") for k in ("fm_dt", "to_dt", "dps_dt"))
    if not all(_DT.fullmatch(v) for v in (fm_dt, to_dt, dps_dt)):
        raise HTTPException(status_code=400, detail="입금 정산을 하려면 출금일을 선택하세요.")   # PB 문구
    check_session_scope(session, h_id, s_id, shop_id)
    if not body.get("keys"):
        raise HTTPException(status_code=400, detail="정산할 줄이 없습니다. 먼저 조회하세요.")
    return _call(settle, conn, h_id, s_id, shop_id, fm_dt, to_dt, dps_dt, body.get("keys"), session.get("username", ""), bool(body.get("apply")))


@router.post("/arbeit/save")
def post_arbeit_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """일자별 일용직 명단 — 명단 추가(새 줄)·고친 줄 저장. 근태 관리자가 아니면 오늘 자료만(PB sct.suw_admin_yn)"""
    session, h_id = _post(request, body)
    admin = is_cc_user(session) or str(session.get("suw_admin_yn") or "N").upper() == "Y"
    return _call(save_arbeit, conn, h_id, session.get("username", ""), _rows(body), admin, lambda h, s, sh: check_session_scope(session, h, s, sh))


@router.post("/excel/save")
def post_excel_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """근무 내역 등록 [엑셀 업로드] body: {h_id, work_dt(조회 시작일), rows}"""
    session, h_id = _post(request, body)
    work_dt = str(body.get("work_dt") or "")
    if not _DT.fullmatch(work_dt):
        raise HTTPException(status_code=400, detail="조회 기간 시작일을 고르세요.")
    return _call(save_excel, conn, h_id, session.get("username", ""), work_dt, _rows(body), lambda h, s, sh: check_session_scope(session, h, s, sh))


@router.post("/receive")
def post_receive(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[근태 자료 수신] body: {h_id, s_id, shop_id, work_dt(기간 끝 날짜 — PB em_to)} — PB: 관리자·대리점·본사만 버튼"""
    session, h_id = _post(request, body, admin=True)
    s_id, shop_id, work_dt = str(body.get("s_id") or ""), str(body.get("shop_id") or "ALL"), str(body.get("work_dt") or "")
    if not _DT.fullmatch(work_dt):
        raise HTTPException(status_code=400, detail="날짜 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id)
    return _call(receive_work, conn, h_id, s_id, shop_id, work_dt)
