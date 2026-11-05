"""
경상비관리 공용 인증·권한 헬퍼
- 세션 확인 + h_id/s_id/shop_id 가 로그인 사용자 범위 안인지 검증
- 범위 규칙은 common_db.check_session_scope (CC 마스터 계정은 전 범위 허용)
"""
from fastapi import HTTPException, Request

from common_db import check_session_scope  # [CCSFG] 범위 검증 공통


def get_session(request: Request) -> dict:
    from main import _get_current_session  # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


# [CCSFG 2026-10-21] 규칙은 common_db.check_session_scope 하나로 (키오스크와 같던 복사본을 합침)
check_scope = check_session_scope
