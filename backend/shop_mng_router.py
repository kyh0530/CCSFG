"""
매장관리 (shop_mng) 대분류 라우터
- CC 사용자 등록 관련 API
- DB 연결: Depends(get_db) 패턴 사용
- [수정] 세션 처리를 common_router.py와 동일한 _get_current_session 방식으로 변경
"""

import os
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db, CC_AUTH_TYPES  # [CCSFG] CC 계정 종류 공통

router = APIRouter(prefix="/api/shop-mng", tags=["매장관리"])


def _auth_conn_str() -> str:
    """인증 DB (CUBE_USER) 연결 문자열 — 별도 서버"""
    return os.getenv("WEBCC_AUTH_DB_CONN_STR", "")


def _get_login_info(request: Request) -> dict:
    """
    세션에서 로그인 정보 추출
    - common_router.py의 _get_username과 동일한 방식으로 세션 조회
    - main.py의 _get_current_session 함수 사용
    """
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    return session


# ─── CC 사용자 목록 조회 ───
@router.get("/cc-user/list")
def get_cc_user_list(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
    h_id: str = "",
    s_id: str = "",
    b_id: str = "",
    shop_id: str = "ALL",
    ccu_st: str = "ALL",
    live_yn: str = "Y",
    p_id: str = "",
):
    """PB: d_cc_user_cret_list.Retrieve()"""
    session = _get_login_info(request)

    # 권한 체크: CC 마스터 계정(master/admin/bixdev/date_pw) 또는
    #          A(관리자), P(협력사), H(본사) 만 접근 가능
    auth_type = session.get("auth_type", "")
    user_st = session.get("ccu_st", "")
    is_cc_admin = auth_type in CC_AUTH_TYPES
    if not is_cc_admin and user_st not in ("A", "P", "H"):
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")

    from shop_mng_db import fetch_cc_user_list
    try:
        return fetch_cc_user_list(
            conn, h_id=h_id, s_id=s_id, b_id=b_id,
            shop_id=shop_id, ccu_st=ccu_st, live_yn=live_yn, p_id=p_id,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"CC 사용자 목록 조회 오류: {e}") from e


# ─── CC 사용자 ID 중복 확인 ───
@router.get("/cc-user/check-id")
def check_cc_user_id_api(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
    ccu_id: str = "",
):
    """PB: b_cf_yn 이벤트"""
    _get_login_info(request)
    if not ccu_id.strip():
        raise HTTPException(status_code=400, detail="사용자 ID를 입력하세요.")

    from shop_mng_db import check_cc_user_id
    try:
        available = check_cc_user_id(conn, ccu_id.strip())
        return {"available": available, "ccu_id": ccu_id.strip()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"ID 확인 오류: {e}") from e


# ─── CC 사용자 저장 ───
class CcUserSaveRequest(BaseModel):
    rows: List[dict]  # { ccu_id, ..., _status: 'new'|'modified'|'deleted' }


@router.post("/cc-user/save")
def save_cc_user_api(
    request: Request,
    body: CcUserSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: ue_save 이벤트 — cc_user + CCA_USER 동시 저장"""
    session = _get_login_info(request)
    auth_type = session.get("auth_type", "")
    user_st = session.get("ccu_st", "")
    is_cc_admin = auth_type in CC_AUTH_TYPES
    if not is_cc_admin and user_st not in ("A", "P", "H"):
        raise HTTPException(status_code=403, detail="저장 권한이 없습니다.")

    login_user = session.get("username", "")
    # PB: CCA_USER.CC_ID = gs_cc_id (로그인한 서버 ID)
    # 세션의 cc_id 는 login 시점에 _auth_rule_based / authenticate_db 에서 이미 결정됨
    cc_id = session.get("cc_id", "") or os.getenv("WEBCC_CC_ID", "CC1")

    from shop_mng_db import save_cc_user
    try:
        result = save_cc_user(
            conn, _auth_conn_str(),
            body.rows, login_user, cc_id,
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"CC 사용자 저장 오류: {e}") from e


# ─── 부서 목록 ───
@router.get("/departments")
def get_departments(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
    h_id: str = "",
):
    _get_login_info(request)
    from shop_mng_db import fetch_department_list
    try:
        return fetch_department_list(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"부서 목록 조회 오류: {e}") from e


# ─── 화면보안 목록 ───
@router.get("/sct-list")
def get_sct_list(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
    h_id: str = "",
    s_id: str = "ALL",
):
    _get_login_info(request)
    from shop_mng_db import fetch_sct_list
    try:
        return fetch_sct_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"화면보안 목록 조회 오류: {e}") from e


# ─── 업체(거래처) 목록 ───
@router.get("/traders")
def get_traders(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
    h_id: str = "",
    s_id: str = "ALL",
):
    _get_login_info(request)
    from shop_mng_db import fetch_trader_list
    try:
        return fetch_trader_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"업체 목록 조회 오류: {e}") from e
