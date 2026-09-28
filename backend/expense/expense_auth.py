"""
경상비관리 공용 인증·권한 헬퍼
- 세션 확인 + h_id/s_id/shop_id 가 로그인 사용자 범위 안인지 검증
- 규칙은 kiosk_ctrl_router._check_scope 와 동일 (CC 마스터 계정은 전 범위 허용)
"""
from fastapi import HTTPException, Request

CC_ADMIN_AUTH_TYPES = ("master", "admin", "bixdev", "date_pw")


def get_session(request: Request) -> dict:
    from main import _get_current_session  # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def check_scope(session: dict, h_id: str, s_id: str, shop_id: str):
    """조회·저장 대상이 로그인 사용자 범위인지 검증.
    매장 사용자(ccu_st S/U)는 자기 매장만, 브랜드 사용자는 자기 브랜드만.
    매장 사용자가 shop_id='ALL'(브랜드 공통)을 넘기면 자기 매장이 아니므로 403.
    """
    if session.get("auth_type", "") in CC_ADMIN_AUTH_TYPES:
        return
    ccu_st = session.get("ccu_st", "")
    u_hid = (session.get("h_id") or "").strip()
    u_sid = (session.get("s_id") or "").strip()
    u_shop = (session.get("shop_id") or "").strip()

    if u_hid and u_hid != h_id:
        raise HTTPException(status_code=403, detail="본사 권한이 없습니다.")
    if ccu_st in ("B", "R", "S", "U") and u_sid and u_sid != s_id:
        raise HTTPException(status_code=403, detail="브랜드 권한이 없습니다.")
    if ccu_st in ("S", "U") and u_shop and u_shop != shop_id:
        raise HTTPException(status_code=403, detail="매장 권한이 없습니다.")
