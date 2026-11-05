"""
고객 관리 등록 - FastAPI 라우터 (/api/customer-cret)
PB w_customer_cret 변환

권한 (개인정보 보호 설계):
  - 화면 접근:  ccu_st in ('A','P','H') 또는 dpte_admin_yn='Y'  (PB open 이벤트와 동일: 관리자/파트너/본사)
  - 원본 열람:  ccu_st in ('A','H','P') / shop_admin_yn='Y' / dpte_admin_yn='Y'  (일반매장 'S'는 마스킹)
               ※ 파트너(P)는 관리자와 동일하게 전체 권한 (2026-09-23 사용자 규정)
  - 저장/수정:  원본 열람 권한자만 (마스킹 값 저장 방지)
  ※ dpte_admin_yn='Y' = 일반 사용자라도 고객관리 권한 부여(cc_user 플래그, CcUserCretRtv 화면)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from mask_utils import mask_customer
from master_data.customer_cret_db import (
    fetch_minor_options, fetch_customer_list, save_customers, find_bulk_duplicates, MAX_LIST_ROWS,
)

router = APIRouter(prefix="/api/customer-cret", tags=["고객관리등록"])


# ────────────────── 세션 / 권한 헬퍼 ──────────────────

def _get_session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


# CC 마스터/관리자 계정(ccu_st 없음, auth_type만 보유) → 전체 권한
from common_db import CC_AUTH_TYPES as _CC_MASTER  # [CCSFG] CC 계정 종류 공통 (common_db)


def _is_cc_master(session: dict) -> bool:
    return session.get("auth_type") in _CC_MASTER


def _require_access(session: dict):
    """화면 접근 권한: CC마스터 / 관리자(A)·파트너(P)·본사(H)·매장(S)·다중매장(U) / 고객관리권한(dpte_admin_yn='Y')"""
    if _is_cc_master(session):
        return
    if session.get("dpte_admin_yn") == "Y":
        return
    if session.get("ccu_st") not in ("A", "P", "H", "S", "U"):
        raise HTTPException(status_code=403, detail="고객관리 사용 권한이 없습니다.")


def _can_unmask(session: dict) -> bool:
    """원본(언마스킹) 열람 권한: CC마스터 / 전체관리자(A)·본사(H)·파트너(P) / 매장관리자(shop_admin) / 고객관리권한(dpte_admin)"""
    return (_is_cc_master(session)
            or session.get("ccu_st") in ("A", "H", "P")
            or session.get("shop_admin_yn") == "Y"
            or session.get("dpte_admin_yn") == "Y")


# 매장이 고정된 계정 — 매장(S)·업로드(U). 화면 PageToolbar 의 매장 잠금과 같은 규칙.
_SHOP_LOCKED_ST = ("S", "U")


def _is_shop_locked(session: dict) -> bool:
    return (session.get("ccu_st") or "") in _SHOP_LOCKED_ST


def _scope_shop_user(session: dict, h_id: str, s_id: str, shop_id: str):
    """
    매장(S)·업로드(U) 사용자는 자기 매장만 조회/저장 가능 → 파라미터 조작 방지를 위해
    세션의 h_id/s_id/shop_id 로 강제 고정(서버측 스코핑). 그 외 권한은 그대로.
    """
    if _is_shop_locked(session):
        return (
            session.get("h_id") or h_id,
            session.get("s_id") or s_id,
            session.get("shop_id") or shop_id,
        )
    return h_id, s_id, shop_id


# ────────────────── 분류 드롭다운 ──────────────────

@router.get("/minor-options")
def get_minor_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _get_session(request)
    _require_access(session)
    h_id, s_id, shop_id = _scope_shop_user(session, h_id, s_id, shop_id)
    try:
        return fetch_minor_options(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 조회 오류: {e}") from e


# ────────────────── 목록 조회 ──────────────────

@router.get("/list")
def get_customer_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL=전체)"),
    csmr_id: str = Query("",  description="분류 ID (빈값=전체)"),
    status:  str = Query("A", description="상태 A=전체/Y=가입/N=탈퇴"),
    kw_nm:   str = Query("",  description="고객명 검색"),
    kw_tel:  str = Query("",  description="전화번호 검색"),
    kw_id:   str = Query("",  description="고객ID 검색"),
    fm_dt:   str = Query("",  description="가입일 시작 YYYY-MM-DD"),
    to_dt:   str = Query("",  description="가입일 종료 YYYY-MM-DD"),
    unmask:  str = Query("N", description="원본 조회 Y/N (권한자만)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _get_session(request)
    _require_access(session)
    h_id, s_id, shop_id = _scope_shop_user(session, h_id, s_id, shop_id)

    # (검색어 없이도 조회 허용 — TOP 상한으로 대량 노출 방지)

    # 원본 조회 권한 확인 (명시 요청 + 권한 동시 충족 시에만 언마스킹)
    do_unmask = (unmask == "Y")
    if do_unmask and not _can_unmask(session):
        raise HTTPException(status_code=403, detail="고객 원본 조회 권한이 없습니다.")

    try:
        rows, truncated = fetch_customer_list(
            conn, h_id, s_id, shop_id, csmr_id, status,
            kw_nm, kw_tel, kw_id, fm_dt, to_dt,
        )
        masked = [mask_customer(r, unmask=do_unmask) for r in rows]
        return {
            "rows": masked,
            "truncated": truncated,
            "max_rows": MAX_LIST_ROWS,
            "can_unmask": _can_unmask(session),
            "unmasked": do_unmask,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ────────────────── 저장 ──────────────────

class CustomerSaveRequest(BaseModel):
    rows: List[dict]


@router.post("/bulk-check")
def check_bulk_duplicates(
    request: Request,
    body: CustomerSaveRequest,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일괄등록 저장 전 고객ID·전화번호 중복 검사 (rows: [{row, cs_id, cs_mst_tel}])"""
    session = _get_session(request)
    _require_access(session)
    # 기존 고객 이름·ID 가 결과에 나오므로 원본 열람 권한자만 (= 일괄등록 가능자)
    if not _can_unmask(session):
        raise HTTPException(status_code=403, detail="고객 정보 저장 권한이 없습니다.")
    h_id, s_id, _ = _scope_shop_user(session, h_id, s_id, "ALL")
    try:
        return find_bulk_duplicates(conn, h_id, s_id, body.rows)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중복 확인 오류: {e}") from e


@router.post("/save")
def save_customer_rows(
    request: Request,
    body: CustomerSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _get_session(request)
    _require_access(session)
    # 마스킹 값 저장 방지: 원본 열람 권한자만 편집/저장 가능
    if not _can_unmask(session):
        raise HTTPException(status_code=403, detail="고객 정보 저장 권한이 없습니다.")
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")

    # 매장(S)·업로드(U) 사용자는 자기 매장으로 강제 스코핑.
    # 일괄등록은 행마다 가입매장을 고르므로, 신규 행의 가입매장도 자기 매장으로 고정한다
    # (행별 가입매장으로 다른 매장에 고객을 만드는 것 방지).
    h_id, s_id, shop_id = _scope_shop_user(session, h_id, s_id, shop_id)
    username = session.get("username", "")
    try:
        return save_customers(conn, h_id, s_id, shop_id, body.rows, username,
                              lock_shop=_is_shop_locked(session))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
