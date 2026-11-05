"""할인쿠폰(무기명 금액쿠폰) 등록 - FastAPI 라우터

등록/무효화는 금액 유가증권을 다루므로 본사·브랜드 관리자만 허용하고,
매장 계정은 조회만 되게 한다.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Optional
import pyodbc

from common_db import get_db
from master_data.gift_coupon_cret_db import (
    fetch_gift_masters,
    save_gift_masters,
    check_dup_dstc_no,
    bulk_save_gift_coupons,
    fetch_gift_coupons,
    fetch_gift_batches,
    void_gift_coupons,
)

router = APIRouter(prefix="/api/gift-coupon-cret", tags=["할인쿠폰 등록"])


def _get_session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _get_username(request: Request) -> str:
    return _get_session(request).get("username", "")


# CC 마스터/관리자 계정(ccu_st 없이 auth_type 만 보유) — crm/_crm_common.py 와 동일
from common_db import CC_AUTH_TYPES as _CC_MASTER  # [CCSFG] CC 계정 종류 공통 (common_db)


def _require_admin(request: Request) -> str:
    """등록·무효화 권한 확인.

    쿠폰은 금액 유가증권이라 발행 권한을 좁힌다. 선불카드 등록(PrepaidCardRtv)과
    같은 '브랜드 이상 권한' 기준 — 지사(R)·매장(S)·업로드(U) 계정은 조회만 가능하다.
    """
    session = _get_session(request)
    if session.get("auth_type") in _CC_MASTER:
        return session.get("username", "")
    if session.get("ccu_st") in ("R", "S", "U"):
        raise HTTPException(
            status_code=403,
            detail="할인쿠폰 등록·취소는 브랜드 이상 권한만 사용할 수 있습니다.")
    return session.get("username", "")


# ── 탭1: 권종 ────────────────────────────────────────────────

@router.get("/master-list")
def get_master_list(
    request: Request,
    h_id:    str = Query(...,  description="본사 ID"),
    s_id:    str = Query(...,  description="브랜드 ID"),
    live_yn: str = Query("A",  description="A=전체, Y=사용, N=미사용"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gift_masters(conn, h_id, s_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"권종 조회 오류: {e}") from e


class MasterSaveRequest(BaseModel):
    rows: List[dict]
    h_id: str
    s_id: str


@router.post("/master-save")
def post_master_save(
    request: Request,
    body: MasterSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _require_admin(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 내용이 없습니다.")
    try:
        return save_gift_masters(conn, body.rows, username, body.h_id, body.s_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"권종 저장 오류: {e}") from e


# ── 탭2: 쿠폰 등록 ─────────────────────────────────────────

class CheckDupRequest(BaseModel):
    h_id: str
    s_id: str
    nos:  List[str]


@router.post("/check-dup")
def post_check_dup(
    request: Request,
    body: CheckDupRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    """업로드 직후 미리보기용 — 이미 등록된 번호만 돌려준다."""
    _get_username(request)
    try:
        found = check_dup_dstc_no(conn, body.h_id, body.s_id, body.nos)
        return {"existing": [{"dstc_no": k, "dst_id": v} for k, v in found.items()]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중복 확인 오류: {e}") from e


class CouponSaveRequest(BaseModel):
    h_id:       str
    s_id:       str
    rows:       List[dict]
    batch_key:  str = ""
    avb_fm_dt:  str = ""
    avb_to_dt:  str = ""
    row_offset: int = 0    # 화면이 나눠 보낼 때의 시작 행 번호(0-base)


@router.post("/coupon-save")
def post_coupon_save(
    request: Request,
    body: CouponSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _require_admin(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 내용이 없습니다.")
    try:
        return bulk_save_gift_coupons(
            conn, body.h_id, body.s_id, body.rows, username,
            body.batch_key, body.avb_fm_dt, body.avb_to_dt, body.row_offset,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"쿠폰 저장 오류: {e}") from e


# ── 탭3: 발행 · 사용 현황 ───────────────────────────────────

@router.get("/coupon-list")
def get_coupon_list(
    request: Request,
    h_id:       str = Query(...,  description="본사 ID"),
    s_id:       str = Query(...,  description="브랜드 ID"),
    dst_id:     str = Query("",   description="권종 ID (빈값=전체)"),
    use_filter: str = Query("ALL", description="ALL=전체, Y=사용, N=미사용, V=등록취소"),
    batch_key:  str = Query("",   description="발행 배치 (빈값=전체)"),
    fm_dt:      str = Query("",   description="등록일 시작 (YYYY-MM-DD)"),
    to_dt:      str = Query("",   description="등록일 종료 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gift_coupons(conn, h_id, s_id, dst_id, use_filter,
                                  batch_key, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"발행 현황 조회 오류: {e}") from e


@router.get("/batch-list")
def get_batch_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gift_batches(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"발행 배치 조회 오류: {e}") from e


class CouponVoidRequest(BaseModel):
    h_id:      str
    s_id:      str
    dstc_nos:  Optional[List[str]] = None
    batch_key: str = ""
    reason:    str = ""


@router.post("/coupon-void")
def post_coupon_void(
    request: Request,
    body: CouponVoidRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    """오등록 쿠폰 무효화. 이미 사용된 건은 대상에서 제외된다."""
    username = _require_admin(request)
    if not body.batch_key and not body.dstc_nos:
        raise HTTPException(status_code=400, detail="취소할 쿠폰을 선택하세요.")
    try:
        voided = void_gift_coupons(conn, body.h_id, body.s_id, username,
                                   body.dstc_nos, body.batch_key, body.reason)
        return {"voided": voided}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"등록취소 오류: {e}") from e
