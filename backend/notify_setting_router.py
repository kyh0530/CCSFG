"""
notify_setting_router.py – 푸시 알림 구독 관리 API (CUBE_ACCDT DB)

push_subscription 테이블은 CUBE_ACCDT(인증 DB)에 위치.
매장 목록 조회만 센터 DB(get_db) 사용.

엔드포인트:
  GET  /api/notify/settings       : 현재 사용자 알림 설정 조회
  POST /api/notify/subscribe      : 푸시 구독 등록/갱신
  POST /api/notify/update-settings: 알림 ON/OFF, 매장 변경
  POST /api/notify/unsubscribe    : 구독 해제
  GET  /api/notify/shops           : 구독 매장 선택용 매장 목록 (센터 DB)
  GET  /api/notify/vapid-key       : VAPID public key 조회
"""

import os
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from typing import Optional
from common_db import get_db, get_conn
from notify_setting_db import (
    fetch_user_settings, upsert_subscription, update_alert_settings,
    delete_subscription, fetch_shops_for_notify,
)

router = APIRouter(prefix="/api/notify", tags=["notify"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _get_session(request: Request) -> dict:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _auth_conn() -> pyodbc.Connection:
    """CUBE_ACCDT 연결 (push_subscription 테이블 소재)"""
    conn_str = os.getenv("WEBCC_AUTH_DB_CONN_STR", "")
    if not conn_str:
        raise HTTPException(status_code=500, detail="AUTH DB 설정 없음")
    conn = get_conn(conn_str)
    conn.timeout = 120
    return conn


# ── 알림 설정 조회 ──

@router.get("/settings")
def get_settings(request: Request):
    username = _get_username(request)
    conn = _auth_conn()
    try:
        result = fetch_user_settings(conn, username)
        if not result:
            return {"alert_stock_yn": "N", "shop_ids": "ALL"}
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 푸시 구독 등록/갱신 ──

class SubscribeRequest(BaseModel):
    endpoint: str
    p256dh: str
    auth: str
    shop_ids: str = "ALL"
    alert_stock_yn: str = "Y"
    alert_hours: str = "09,10,11,12,13,14,15,16,17,18,19,20,21"

@router.post("/subscribe")
def subscribe(request: Request, body: SubscribeRequest):
    session = _get_session(request)
    username = session.get("username", "")
    h_id = session.get("h_id", "")
    s_id = session.get("s_id", "")
    conn = _auth_conn()
    try:
        return upsert_subscription(
            conn, username, h_id, s_id,
            body.endpoint, body.p256dh, body.auth,
            body.shop_ids, body.alert_stock_yn,
            body.alert_hours,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"구독 등록 오류: {e}") from e
    finally:
        conn.close()


# ── 알림 설정 변경 (ON/OFF, 매장) ──

class UpdateSettingsRequest(BaseModel):
    alert_stock_yn: Optional[str] = None
    shop_ids: Optional[str] = None
    alert_hours: Optional[str] = None

@router.post("/update-settings")
def update_settings(request: Request, body: UpdateSettingsRequest):
    username = _get_username(request)
    conn = _auth_conn()
    try:
        return update_alert_settings(
            conn, username,
            alert_stock_yn=body.alert_stock_yn,
            shop_ids=body.shop_ids,
            alert_hours=body.alert_hours,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"설정 변경 오류: {e}") from e
    finally:
        conn.close()


# ── 구독 해제 ──

class UnsubscribeRequest(BaseModel):
    endpoint: str

@router.post("/unsubscribe")
def unsubscribe(request: Request, body: UnsubscribeRequest):
    username = _get_username(request)
    conn = _auth_conn()
    try:
        return delete_subscription(conn, username, body.endpoint)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"구독 해제 오류: {e}") from e
    finally:
        conn.close()


# ── 매장 목록 (센터 DB — shop 테이블) ──

@router.get("/shops")
def get_shops(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _get_session(request)
    h_id = session.get("h_id", "")
    s_id = session.get("s_id", "")
    ccu_st = session.get("ccu_st", "")
    shop_id = session.get("shop_id", "")
    # 매장 권한(S/U)이면 본인 매장만 조회
    only_shop_id = shop_id if ccu_st in ("S", "U") else None
    try:
        return fetch_shops_for_notify(conn, h_id, s_id, only_shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


# ── VAPID Public Key ──

@router.get("/vapid-key")
def get_vapid_key():
    key = os.getenv("VAPID_PUBLIC_KEY", "")
    if not key:
        raise HTTPException(status_code=500, detail="VAPID 키가 설정되지 않았습니다.")
    return {"publicKey": key}
