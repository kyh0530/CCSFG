"""
kiosk_ctrl_router.py – 키오스크 원격 제어 FastAPI 라우터

엔드포인트:
    GET  /api/kiosk-ctrl/last     매장 마지막 명령 + heartbeat 조회
    POST /api/kiosk-ctrl/register 원격 명령 등록 (pc_restart / kiosk_stop / kiosk_restart)

권한 체크:
    - 로그인 필수 (_get_username)
    - 자기 본사(h_id) 범위 내에서만 호출 가능
    - ccu_st in ('S','U')일 경우 해당 매장(shop_id)만 허용
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from kiosk_ctrl_db import fetch_last_status, register_cmd, CMD_TYPES_USER

router = APIRouter(prefix="/api/kiosk-ctrl", tags=["키오스크원격제어"])


def _get_session(request: Request) -> dict:
    from main import _get_current_session  # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _check_scope(session: dict, h_id: str, s_id: str, shop_id: str):
    """세션 권한 기준으로 h_id/s_id/shop_id 파라미터가 본인 범위인지 검증."""
    ccu_st = session.get("ccu_st", "")
    auth_type = session.get("auth_type", "")
    is_cc_admin = auth_type in ("master", "admin", "bixdev", "date_pw")
    if is_cc_admin:
        return  # CC 마스터 계정은 전 범위 허용

    u_hid = (session.get("h_id") or "").strip()
    u_sid = (session.get("s_id") or "").strip()
    u_shop = (session.get("shop_id") or "").strip()

    if u_hid and u_hid != h_id:
        raise HTTPException(status_code=403, detail="본사 권한이 없습니다.")
    if ccu_st in ("B", "R", "S", "U") and u_sid and u_sid != s_id:
        raise HTTPException(status_code=403, detail="브랜드 권한이 없습니다.")
    if ccu_st in ("S", "U") and u_shop and u_shop != shop_id:
        raise HTTPException(status_code=403, detail="매장 권한이 없습니다.")


class RegisterPayload(BaseModel):
    h_id:     str
    s_id:     str
    shop_id:  str
    cmd_type: str   # pc_restart | kiosk_stop | kiosk_restart


@router.get("/last")
def get_last(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장의 마지막 일반 명령 1건 + heartbeat 정보를 반환."""
    session = _get_session(request)
    _check_scope(session, h_id, s_id, shop_id)
    try:
        return fetch_last_status(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/register")
def post_register(
    request: Request,
    payload: RegisterPayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    """원격 명령 등록 (이전 진행 중 명령은 CANCEL 처리됨)."""
    session = _get_session(request)
    _check_scope(session, payload.h_id, payload.s_id, payload.shop_id)

    cmd_type = (payload.cmd_type or "").strip()
    if cmd_type not in CMD_TYPES_USER:
        raise HTTPException(
            status_code=400,
            detail=f"허용되지 않은 명령입니다. 허용: {', '.join(CMD_TYPES_USER)}",
        )

    reg_id = session.get("username", "")
    if not (payload.shop_id or "").strip() or payload.shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")

    try:
        return register_cmd(
            conn,
            payload.h_id, payload.s_id, payload.shop_id,
            cmd_type, reg_id,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"등록 오류: {e}") from e
