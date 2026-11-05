"""
suw_cret_router.py  –  근태 일정 등록 API  [CCSFG 2026-10-26]
PB 원본: w_suw_cret / DB: suw_cret_db.py
  GET  /api/suw-cret/tab?tab=day|month|cnt|style
  POST /api/suw-cret/day/save      일자별 근태 등록 저장 (1단계)
권한: 로그인 + 계정 범위(common_db.check_session_scope). 근태 관리자(suw_admin_yn, CC 계정 포함)는 마감 확인을 건너뜀(PB).
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db, is_cc_user
from suser_work.suw_cret_db import fetch_tab, save_day

router = APIRouter(prefix="/api/suw-cret", tags=["근태 일정 등록"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")
_YM = re.compile(r"\d{4}-\d{2}(-\d{2})?")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _suw_admin(session) -> bool:
    return is_cc_user(session) or str(session.get("suw_admin_yn") or "N").upper() == "Y"


@router.get("/tab")
def get_tab(request: Request, tab: str = Query(..., description="day·month·cnt·style"),
            h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
            day: str = Query("", description="일자별 탭 일자"), fm_dt: str = Query("", description="월(YYYY-MM) 또는 시작일"),
            to_dt: str = Query(""), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if tab not in ("day", "month", "cnt", "style"):
        raise HTTPException(status_code=400, detail="탭 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if tab == "day":
        if not shop_id or shop_id == "ALL":
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")  # PB f_msg(401)
        if not _DT.fullmatch(day or ""):
            raise HTTPException(status_code=400, detail="일자 형식 오류 (YYYY-MM-DD)")
    elif tab == "cnt":
        if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
            raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    elif not _YM.fullmatch(fm_dt or ""):
        raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_tab(conn, tab, h_id, s_id, shop_id or "ALL", day, fm_dt, to_dt, str(session.get("ccu_st") or ""))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/day/save")
def post_day_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, shop_id, day, rows(화면에 보이는 줄 전부 — PB 처럼)}"""
    session = _session(request)
    h_id, s_id, shop_id, day = (str(body.get(k) or "").strip() for k in ("h_id", "s_id", "shop_id", "day"))
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    rows = body.get("rows") or []
    if not rows:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return save_day(conn, h_id, s_id, shop_id, day, session.get("username", ""), rows, _suw_admin(session))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ═════════ 2단계 (2026-10-27) ═════════
from suser_work.suw_cret_db import delete_month_person, erp_send, make_month, receive_caps, save_month, save_month_memo  # noqa: E402


def _admin_aph(session) -> bool:
    """PB: 관리자 A·대리점 P·본사 H (+CC 계정)"""
    return is_cc_user(session) or session.get("ccu_st") in ("A", "P", "H")


def _call(fn, *a):
    try:
        return fn(*a)
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


def _body(request: Request, body: dict):
    session = _session(request)
    h_id, s_id, shop_id = (str(body.get(k) or "").strip() for k in ("h_id", "s_id", "shop_id"))
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    return session, h_id, s_id, shop_id or "ALL"


@router.post("/month/save")
def post_month_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """월별 근태 코드·메모 저장 — 근태 관리자만(PB). body: {h_id, s_id, shop_id, ym, rows}"""
    session, h_id, s_id, shop_id = _body(request, body)
    ym = str(body.get("ym") or "")
    if not _YM.fullmatch(ym):
        raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    if not body.get("rows"):
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    return _call(save_month, conn, h_id, ym, session.get("username", ""), body["rows"], _suw_admin(session),
                 lambda h, s, sh: check_session_scope(session, h, s, sh))


@router.post("/month/memo")
def post_month_memo(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """월별 표 칸 메모 바로 저장 — body: {h_id, s_id, shop_id, suser_id, suw_no, suw_dt, memo} (shop_id = 그 줄의 매장)"""
    session, h_id, s_id, shop_id = _body(request, body)
    return _call(save_month_memo, conn, h_id, s_id, shop_id, str(body.get("suser_id") or ""), body.get("suw_no"),
                 str(body.get("suw_dt") or ""), body.get("memo"))


@router.post("/month/make")
def post_month_make(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[신규] 월간 근무표 생성 — body: {h_id, s_id, shop_id, ym}"""
    session, h_id, s_id, shop_id = _body(request, body)
    ym = str(body.get("ym") or "")
    if not _YM.fullmatch(ym):
        raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    return _call(make_month, conn, h_id, s_id, shop_id, ym, session.get("username", ""))


@router.post("/month/delete")
def post_month_delete(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[삭제] 고른 직원의 그 달 근무표 — body: {h_id, s_id, shop_id, ym, suser_id, suw_no, suser_nm}"""
    session, h_id, s_id, shop_id = _body(request, body)
    ym = str(body.get("ym") or "")
    if not _YM.fullmatch(ym):
        raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    return _call(delete_month_person, conn, h_id, s_id, shop_id, ym, str(body.get("suser_id") or ""), body.get("suw_no"),
                 str(body.get("suser_nm") or ""))


@router.post("/receive")
def post_receive(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[근태 자료 수신] — 관리자·대리점·본사 계정만(PB). body: {h_id, s_id, shop_id, day}"""
    session, h_id, s_id, shop_id = _body(request, body)
    if not _admin_aph(session):
        raise HTTPException(status_code=403, detail="이 기능은 관리자·대리점·본사 계정만 쓸 수 있습니다.")
    day = str(body.get("day") or "")
    if not _DT.fullmatch(day):
        raise HTTPException(status_code=400, detail="일자 형식 오류 (YYYY-MM-DD)")
    return _call(receive_caps, conn, h_id, s_id, shop_id, day)


@router.post("/erp")
def post_erp(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """[ERP 전송] — 관리자·대리점·본사 또는 근태 관리자(PB p_erp_if). body: {h_id, s_id, shop_id, day}"""
    session, h_id, s_id, shop_id = _body(request, body)
    if not (_admin_aph(session) or _suw_admin(session)):
        raise HTTPException(status_code=403, detail="이 기능은 관리자·대리점·본사 계정 또는 근태 관리자만 쓸 수 있습니다.")
    day = str(body.get("day") or "")
    if not _DT.fullmatch(day):
        raise HTTPException(status_code=400, detail="일자 형식 오류 (YYYY-MM-DD)")
    return _call(erp_send, conn, h_id, s_id, shop_id, day, session.get("username", ""))
