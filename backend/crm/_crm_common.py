"""
_crm_common.py  –  CRM 모듈 공통 헬퍼 (세션/권한/마스킹/행 변환)

개인정보 보호 설계(docs/고객관리_개인정보보호_설계.md) 권한 모델을
customer_cret_router.py 와 동일하게 적용한다. CRM 고객 화면(360/포인트/외상/마케팅)이
모두 재사용 → 중복 정의 금지.
"""

from decimal import Decimal
from fastapi import HTTPException, Request


# ────────────────── 세션 / 권한 ──────────────────

def get_session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


# CC 마스터/관리자 계정(ccu_st 없음, auth_type만 보유) → 전체 권한
from common_db import CC_AUTH_TYPES as _CC_MASTER  # [CCSFG] CC 계정 종류 공통 (common_db)


def _is_cc_master(session: dict) -> bool:
    return session.get("auth_type") in _CC_MASTER


def require_access(session: dict):
    """화면 접근 권한: CC마스터 / 관리자(A)·파트너(P)·본사(H)·매장(S)·다중매장(U) / 고객관리권한(dpte_admin_yn='Y')"""
    if _is_cc_master(session):
        return
    if session.get("dpte_admin_yn") == "Y":
        return
    if session.get("ccu_st") not in ("A", "P", "H", "S", "U"):
        raise HTTPException(status_code=403, detail="고객(CRM) 사용 권한이 없습니다.")


def can_unmask(session: dict) -> bool:
    """원본(언마스킹) 열람 권한: CC마스터 / 전체관리자(A)·본사(H)·파트너(P) / 매장관리자(shop_admin) / 고객관리권한(dpte_admin)
    파트너(P)는 관리자와 동일하게 전체 권한 (2026-09-23 사용자 규정)."""
    return (_is_cc_master(session)
            or session.get("ccu_st") in ("A", "H", "P")
            or session.get("shop_admin_yn") == "Y"
            or session.get("dpte_admin_yn") == "Y")


def scope_shop_user(session: dict, h_id: str, s_id: str, shop_id: str):
    """매장(S) 사용자는 자기 매장으로 강제 스코핑 (파라미터 조작 방지)."""
    if session.get("ccu_st") == "S":
        return (
            session.get("h_id") or h_id,
            session.get("s_id") or s_id,
            session.get("shop_id") or shop_id,
        )
    return h_id, s_id, shop_id


# ────────────────── 행 변환 ──────────────────

def conv(val):
    """datetime → isoformat, Decimal → int/float."""
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def rows_to_dicts(cur):
    columns = [d[0] for d in cur.description]
    return [{c: conv(v) for c, v in zip(columns, row)} for row in cur.fetchall()]
