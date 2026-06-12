"""
선불카드 현황 - FastAPI 라우터
화면명: PrepaidCardRtv (기타관리 - 선불카드)
등록위치: etcRtv 라우터 그룹
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Optional
from common_db import get_db
from etcRtv.PrepaidCardRtv_db import (
    fetch_prepaid_usage_detail,
    fetch_prepaid_entry_detail,
    fetch_prepaid_entry_sum,
    fetch_prepaid_card_list,
    save_prepaid_card,
    insert_prepaid_cards,
    fetch_prepaid_card_entry_pop,
    fetch_prepaid_shop_config,
    save_prepaid_shop_config,
)

router = APIRouter(prefix="/api/etcRtv/prepaidCard", tags=["선불카드 현황"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ─────────────────────────────────────────────
# 탭1: 사용 세부 내역
# ─────────────────────────────────────────────
@router.get("/usageDetail")
def get_usage_detail(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_prepaid_usage_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"사용 내역 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭2: 충전 세부 내역
# ─────────────────────────────────────────────
@router.get("/entryDetail")
def get_entry_detail(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_prepaid_entry_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"충전 내역 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭3: 매장별 합계
# ─────────────────────────────────────────────
@router.get("/entrySum")
def get_entry_sum(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("ALL", description="브랜드 ID (ALL=전체)"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_prepaid_entry_sum(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 합계 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭4: 카드 발행 현황
# ─────────────────────────────────────────────
@router.get("/cardList")
def get_card_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("ALL", description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_prepaid_card_list(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카드 발행 현황 조회 오류: {e}") from e


class PrepaidCardSaveItem(BaseModel):
    h_id: str
    s_id: str
    pc_ppc_no: str
    live_yn: str = "Y"
    pc_memo: Optional[str] = ""
    pc_info: Optional[str] = ""


class PrepaidCardSaveRequest(BaseModel):
    rows: List[PrepaidCardSaveItem]


@router.post("/cardSave")
def post_card_save(
    request: Request,
    body: PrepaidCardSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_prepaid_card(conn, [r.dict() for r in body.rows], username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카드 저장 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭6: 선불카드 신규 등록 (타 POS 일괄 이관 포함)
# ─────────────────────────────────────────────
class PrepaidCardCretItem(BaseModel):
    shop_id: str                              # 발급(가입) 매장 ID
    ppc_no: str                               # 선불카드 번호
    ppc_add_amt: float = 0                    # 총 충전금액
    ppc_use_amt: float = 0                    # 총 사용금액
    ppc_avb_amt: Optional[float] = None       # 가용금액 (미입력 시 충전-사용)
    ppc_cret_dt: Optional[str] = None         # 등록일 YYYY-MM-DD (미입력 시 오늘)
    live_yn: str = "Y"                        # 사용여부


class PrepaidCardCretRequest(BaseModel):
    h_id: str
    s_id: str                                 # 브랜드 (매장 유효성 검증용, 저장은 s_id='ALL')
    rows: List[PrepaidCardCretItem]


@router.post("/cardCret")
def post_card_cret(
    request: Request,
    body: PrepaidCardCretRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return insert_prepaid_cards(
            conn, body.h_id, body.s_id, [r.dict() for r in body.rows], username
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카드 등록 오류: {e}") from e


# ─────────────────────────────────────────────
# 팝업: 선불카드 세부내역 (탭4 더블클릭)
# ─────────────────────────────────────────────
@router.get("/cardEntryPop")
def get_card_entry_pop(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    ppc_no:  str = Query(..., description="선불카드 번호"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_prepaid_card_entry_pop(conn, h_id, ppc_no, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카드 세부내역 조회 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭5: 매장별 환경 설정
# ─────────────────────────────────────────────
@router.get("/shopConfig")
def get_shop_config(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    b_id:    str = Query("",  description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    live_yn: str = Query("N", description="폐점 포함 여부"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_prepaid_shop_config(conn, h_id, s_id, b_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 설정 조회 오류: {e}") from e


class ShopConfigSaveItem(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    ppce_oln_use_yn: str = "Y"
    tml_use_yn: str = "Y"
    ppce_cash_use_yn: str = "Y"


class ShopConfigSaveRequest(BaseModel):
    rows: List[ShopConfigSaveItem]


@router.post("/shopConfigSave")
def post_shop_config_save(
    request: Request,
    body: ShopConfigSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_prepaid_shop_config(conn, [r.dict() for r in body.rows], username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 설정 저장 오류: {e}") from e
