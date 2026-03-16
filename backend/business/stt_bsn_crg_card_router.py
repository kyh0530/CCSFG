from fastapi import APIRouter, Depends, HTTPException, Query, Request
import pyodbc
from common_db import get_db
from business.stt_bsn_crg_card_db import (
    fetch_tab1_all, fetch_tab1_acq, fetch_tab1_ppc, fetch_tab1_bec, fetch_tab1_bct,
    fetch_tab2_all, fetch_tab2_acq, fetch_tab2_bec, fetch_tab2_bct, fetch_tab2_ppc,
    fetch_tab3_card, fetch_tab3_all, fetch_tab3_bec, fetch_tab3_bct, fetch_tab3_ppc,
    fetch_tab4_mkr_dtl,
    fetch_tab5_mkr_month,
)

router = APIRouter(prefix="/api/stt-bsn-crg-card", tags=["카드사별분석"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _require_s_id(s_id: str):
    if not s_id:
        raise HTTPException(status_code=400, detail="지사를 선택하세요.")


# ── 탭1 ──────────────────────────────────────

@router.get("/tab1-all")
def get_tab1_all(request: Request,
    h_id: str = Query(...), s_id: str = Query(default=''), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request)
    try:
        return fetch_tab1_all(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭1 전체 조회 오류: {e}") from e

@router.get("/tab1-acq")
def get_tab1_acq(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab1_acq(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭1 매출 조회 오류: {e}") from e

@router.get("/tab1-ppc")
def get_tab1_ppc(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab1_ppc(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭1 선불카드 조회 오류: {e}") from e

@router.get("/tab1-bec")
def get_tab1_bec(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab1_bec(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭1 상품권 조회 오류: {e}") from e

@router.get("/tab1-bct")
def get_tab1_bct(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab1_bct(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭1 미선수금 조회 오류: {e}") from e

# ── 탭2 ──────────────────────────────────────

@router.get("/tab2-all")
def get_tab2_all(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab2_all(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭2 전체 조회 오류: {e}") from e

@router.get("/tab2-acq")
def get_tab2_acq(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab2_acq(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭2 매출 조회 오류: {e}") from e

@router.get("/tab2-bec")
def get_tab2_bec(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab2_bec(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭2 상품권 조회 오류: {e}") from e

@router.get("/tab2-bct")
def get_tab2_bct(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab2_bct(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭2 미선수금 조회 오류: {e}") from e

@router.get("/tab2-ppc")
def get_tab2_ppc(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab2_ppc(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭2 선불카드 조회 오류: {e}") from e

# ── 탭3 (★ 체크박스 필터는 클라이언트에서 처리) ──

@router.get("/tab3-card")
def get_tab3_card(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab3_card(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭3 매출 조회 오류: {e}") from e

@router.get("/tab3-all")
def get_tab3_all(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab3_all(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭3 전체 조회 오류: {e}") from e

@router.get("/tab3-bec")
def get_tab3_bec(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab3_bec(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭3 상품권 조회 오류: {e}") from e

@router.get("/tab3-bct")
def get_tab3_bct(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab3_bct(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭3 미선수금 조회 오류: {e}") from e

@router.get("/tab3-ppc")
def get_tab3_ppc(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab3_ppc(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭3 선불카드 조회 오류: {e}") from e

# ── 탭4 ──────────────────────────────────────

@router.get("/tab4-mkr-dtl")
def get_tab4_mkr_dtl(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab4_mkr_dtl(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭4 단말기승인 조회 오류: {e}") from e

# ── 탭5 ──────────────────────────────────────

@router.get("/tab5-mkr-month")
def get_tab5_mkr_month(request: Request,
    h_id: str = Query(...), s_id: str = Query(...), b_id: str = Query(default=''),
    shop_id: str = Query(default='ALL'), fm_dt: str = Query(...), to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request); _require_s_id(s_id)
    try:
        return fetch_tab5_mkr_month(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"탭5 월별금액 조회 오류: {e}") from e
