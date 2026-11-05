"""
선불카드 현황 - FastAPI 라우터
화면명: PrepaidCardRtv (기타관리 - 선불카드)
등록위치: etcRtv 라우터 그룹
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Optional
from common_db import get_db, CC_AUTH_TYPES  # [CCSFG] CC 계정 종류 공통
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
    fetch_prepaid_card_info,
    fetch_prepaid_cards_info,
    adjust_prepaid_cards,
)

router = APIRouter(prefix="/api/etcRtv/prepaidCard", tags=["선불카드 현황"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _session(request: Request) -> dict:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _is_cc_account(session: dict) -> bool:
    """CC 마스터 계정 — cc_user 테이블에 없어 권한 컬럼이 없으므로 모든 검사를 통과시킨다."""
    return session.get("auth_type") in CC_AUTH_TYPES


def _require_ppcard_admin(session: dict, action: str) -> None:
    """선불카드 관리자(cc_user.ppcard_admin_yn) 검사.

    매장별 환경설정 · 선불카드 등록 · 잔액 조정 · 카드 사용중지 저장에 공통 적용.
    화면(PrepaidCardRtv.jsx)에서도 같은 기준으로 버튼을 막지만, API 직접 호출을 막으려면 서버 검사가 필요하다.
    """
    if _is_cc_account(session):
        return
    if (session.get("ppcard_admin_yn") or "N").strip().upper() != "Y":
        raise HTTPException(
            status_code=403,
            detail=f"선불카드 관리자 권한이 없어 {action}할 수 없습니다. 관리자에게 권한을 요청하세요.",
        )


def _require_brand_level(session: dict, action: str) -> None:
    """브랜드 이상 권한 — 지사(R)·매장(S)·업로드전용(U) 제외."""
    if _is_cc_account(session):
        return
    if (session.get("ccu_st") or "") in ("R", "S", "U"):
        raise HTTPException(status_code=403, detail=f"브랜드 이상 권한만 {action}할 수 있습니다.")


def _get_adjust_username(request: Request) -> str:
    """잔액 조정 권한 — 브랜드 이상 + 선불카드 관리자."""
    session = _session(request)
    _require_brand_level(session, "잔액을 조정")
    _require_ppcard_admin(session, "잔액을 조정")
    return session.get("username", "")


def _get_cret_username(request: Request) -> str:
    """선불카드 등록 권한 — 브랜드 이상 + 선불카드 관리자."""
    session = _session(request)
    _require_brand_level(session, "선불카드를 등록")
    _require_ppcard_admin(session, "선불카드를 등록")
    return session.get("username", "")


def _get_ppcard_admin_username(request: Request, action: str) -> str:
    """선불카드 관리자 전용 저장 (매장별 환경설정 · 카드 사용중지)."""
    session = _session(request)
    _require_ppcard_admin(session, action)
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
    inc_orphan: str = Query("N", description="주문 미연결 사용(차감) 건 포함 Y/N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_prepaid_usage_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt,
                                          inc_orphan=(inc_orphan or "").upper() == "Y")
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
    username = _get_ppcard_admin_username(request, "카드 사용여부를 저장")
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
    username = _get_cret_username(request)
    try:
        return insert_prepaid_cards(
            conn, body.h_id, body.s_id, [r.dict() for r in body.rows], username
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카드 등록 오류: {e}") from e


# ─────────────────────────────────────────────
# 탭7: 잔액 조정 (기존 카드 증액/감액)
# ─────────────────────────────────────────────
@router.get("/cardInfo")
def get_card_info(
    request: Request,
    h_id:   str = Query(..., description="본사 ID"),
    ppc_no: str = Query(..., description="선불카드 번호"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """카드 단건 현재 잔액 조회 (잔액 조정 탭 — 카드번호 입력 시)"""
    _get_username(request)
    try:
        no = ppc_no.strip()
        info = fetch_prepaid_card_info(conn, h_id, no)
        if not info:
            return {"found": False, "ppc_no": no}
        return {"found": True, **info}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카드 조회 오류: {e}") from e


class PrepaidCardInfoBulkRequest(BaseModel):
    h_id: str
    ppc_nos: List[str]                        # 조회할 카드번호 목록 (엑셀 업로드/전체 재조회)


@router.post("/cardInfoBulk")
def post_card_info_bulk(
    request: Request,
    body: PrepaidCardInfoBulkRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    """카드 잔액 일괄 조회 — 행별 단건 호출(수백 회 왕복) 대체. 미등록 카드는 결과에서 빠진다."""
    _get_username(request)
    if len(body.ppc_nos) > 1000:
        raise HTTPException(status_code=400, detail="한 번에 조회할 수 있는 카드는 최대 1,000건입니다.")
    try:
        return {"cards": fetch_prepaid_cards_info(conn, body.h_id, body.ppc_nos)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카드 잔액 조회 오류: {e}") from e


class PrepaidCardAdjustItem(BaseModel):
    shop_id: str                              # 처리 매장 ID (수불 내역의 shop_id)
    ppc_no: str                               # 선불카드 번호
    adj_amt: float                            # 조정금액 (+증액 / -감액, 0 불가)
    memo: str = ""                            # 조정사유 (필수)


class PrepaidCardAdjustRequest(BaseModel):
    h_id: str
    s_id: str                                 # 브랜드 (매장 유효성 검증용)
    bsn_dt: Optional[str] = None              # 조정 영업일 YYYY-MM-DD (미입력 시 오늘)
    rows: List[PrepaidCardAdjustItem]


@router.post("/cardAdjust")
def post_card_adjust(
    request: Request,
    body: PrepaidCardAdjustRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    """잔액 조정 — 전체 행 단일 트랜잭션 (하나라도 실패 시 전부 롤백, errors 로 반환)"""
    username = _get_adjust_username(request)
    try:
        return adjust_prepaid_cards(
            conn, body.h_id, body.s_id, body.bsn_dt, [r.dict() for r in body.rows], username
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"잔액 조정 오류: {e}") from e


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
    username = _get_ppcard_admin_username(request, "매장별 환경설정을 저장")
    try:
        return save_prepaid_shop_config(conn, [r.dict() for r in body.rows], username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 설정 저장 오류: {e}") from e
