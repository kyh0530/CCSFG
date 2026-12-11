"""
bsn_freeform_router.py  –  영업일보 API (매출분석 > 영업일보)
PB 원본: w_bsn_freeform / DB: bsn_freeform_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import get_db, require_session_scope
from business import bsn_freeform_db as db

router = APIRouter(prefix="/api/bsn-freeform", tags=["영업일보"])

_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _need(h_id: str, s_id: str):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")      # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")    # PB f_msg(402)


def _dt(v: str, name: str = "일자") -> str:
    if not v or not _DT.fullmatch(v[:10]):
        raise HTTPException(status_code=400, detail=f"{name} 형식 오류 (YYYY-MM-DD)")
    return v[:10]


def _shop(shop_id: str):
    if not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")      # PB f_msg(401)


@router.get("/forms")
def get_forms(request: Request, h_id: str = Query("", description="로그인 본사 ID")):
    _get_username(request)
    return {"day": db.FORMS_DAY, "term": [f for f in db.FORMS_TERM if not f.get("hidden")],
            "termAll": db.FORMS_TERM,
            "defaultDay": db.DEFAULT_DAY.get(h_id, "FORM_CUBE"), "defaultTerm": db.DEFAULT_TERM.get(h_id, "FORM_BJG")}


@router.get("/day")
def get_day(
    request: Request,
    form: str = Query(..., description="양식 ID (FORM_SH_NEW …)"),
    h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
    fm_dt: str = Query(...), to_dt: str = Query(""),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    _need(h_id, s_id)
    if form not in ("FORM_BUSAN_ART1", "FORM_BUSAN_ART2"):   # 부산시립미술관 양식만 전체 매장 조회
        _shop(shop_id)
    try:
        return db.fetch_day(conn, form, h_id, s_id, shop_id, _dt(fm_dt), _dt(to_dt) if to_dt else _dt(fm_dt))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/term")
def get_term(
    request: Request,
    form: str = Query(...), his_term: bool = Query(False, description="HIS2: 기간별(True) / 일자별(False)"),
    h_id: str = Query(...), s_id: str = Query(""), b_id: str = Query(""), shop_id: str = Query("ALL"),
    fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    require_session_scope(request, h_id, s_id, shop_id)
    _need(h_id, s_id)
    if form not in ("FORM_PTM", "FORM_BJG", "FORM_HIS", "FORM_HIS2"):
        _shop(shop_id)
    if form in ("FORM_HIS", "FORM_HIS2") and h_id != "H18005":
        raise HTTPException(status_code=400, detail="영업일보 유형이 다릅니다. 다른 일보를 선택해 주세요.")
    try:
        return db.fetch_term(conn, form, his_term, h_id, s_id, b_id, shop_id, _dt(fm_dt), _dt(to_dt))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/close-check")
def get_close_check(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
                    bsn_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request)
    try:
        return {"closed": db.close_check(conn, h_id, s_id, shop_id, _dt(bsn_dt)) != 0}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"마감 확인 오류: {e}") from e


@router.post("/close")
def post_close(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """마감 (PB p_1): 이미 마감이면 거절, 아니면 f_bsn_close 'F','ALL'"""
    user = _get_username(request)
    h_id, s_id, shop_id = body.get("h_id", ""), body.get("s_id", ""), body.get("shop_id", "")
    _need(h_id, s_id)
    _shop(shop_id)
    d = _dt(body.get("bsn_dt", ""))
    try:
        if db.close_check(conn, h_id, s_id, shop_id, d) != 0:
            raise HTTPException(status_code=409, detail=f"{d}일자 자료는 이미 마감이 완료 되었습니다. 마감된 자료는 전송을 할수 없습니다.\n본사담당자에게 문의 하시기 바랍니다.")
        db.close_do(conn, h_id, s_id, shop_id, d, user)
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"마감 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """저장 (PB ue_save): 마감된 날은 거절 → 바꾼 칸만 UPDATE"""
    user = _get_username(request)
    h_id, s_id, shop_id = body.get("h_id", ""), body.get("s_id", ""), body.get("shop_id", "")
    _need(h_id, s_id)
    d = _dt(body.get("bsn_dt", ""))
    values = body.get("values") or {}
    if not isinstance(values, dict) or not values:
        raise HTTPException(status_code=400, detail="저장할 내용이 없습니다.")
    try:
        if db.close_check(conn, h_id, s_id, shop_id, d) != 0:
            raise HTTPException(status_code=409, detail="마감이 완료되었습니다. 저장을 할수 없습니다.\n데이터를 저장 하려면 본사담당자에게 문의 하시기 바랍니다.")
        n = db.save_memo(conn, body.get("form", ""), h_id, s_id, shop_id, d, values, user)
        return {"ok": True, "rows": n}
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.get("/dore-info")
def get_dore_info(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
                  bsn_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request)
    _need(h_id, s_id)
    _shop(shop_id)
    try:
        return db.dore_info_get(conn, h_id, s_id, shop_id, _dt(bsn_dt))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/dore-info")
def post_dore_info(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    user = _get_username(request)
    h_id, s_id, shop_id = body.get("h_id", ""), body.get("s_id", ""), body.get("shop_id", "")
    _need(h_id, s_id)
    _shop(shop_id)
    try:
        db.dore_info_save(conn, h_id, s_id, shop_id, _dt(body.get("bsn_dt", "")), body.get("values") or {}, user)
        return {"ok": True}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.get("/popup")
def get_popup(
    request: Request,
    title: str = Query(..., description="세부 내역 종류 (봉사료, 할인 내역 …)"),
    h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
    bsn_dt: str = Query("", description="영업일보 일자 — 처음 열 때 기간 계산용"),
    fm_dt: str = Query(""), to_dt: str = Query(""),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    _need(h_id, s_id)
    try:
        if not fm_dt:
            fm_dt, to_dt = db.popup_default_dates(title, _dt(bsn_dt))
        return db.fetch_popup(conn, title, h_id, s_id, shop_id, _dt(fm_dt), _dt(to_dt or fm_dt))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/so-minor")
def get_so_minor(request: Request, h_id: str = Query(...), s_id: str = Query(...), gdmj_id: str = Query(...),
                 conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request)
    try:
        return db.fetch_so_minor(conn, h_id, s_id, gdmj_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
