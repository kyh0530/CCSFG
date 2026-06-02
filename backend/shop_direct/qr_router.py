"""
shop_direct/qr_router.py — cubeQR 전용 직접 호출 라우터

cubeQR (별도 서버, 카페24 호스팅) 가 webCC 마스터 데이터를 풀(pull) 하거나
주문 결과를 푸시할 때 사용. 매장 단위 QR 전용 토큰(SHOP_QR_API_TOKEN) 으로 인증.

인증:
  shop_token_auth.get_qr_shop_db (require_app("CUBEQR") + DB 연결)
  - X-Shop-App 헤더가 CUBEQR 인 요청만 통과
  - 다른 단말(CubeStation 등) 토큰으로 이 라우터 호출 시 403

엔드포인트:
  GET /api/shop-direct/qr/ping   토큰 검증/연결 확인용 (운영 단계 디버깅)
  (실제 마스터 동기화·주문 콜백 등은 별도 PR 에서 추가)
"""
from __future__ import annotations

import logging

import pyodbc
from fastapi import APIRouter, Depends, HTTPException

from shop_token_auth import get_qr_shop_db, require_app

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shop-direct/qr", tags=["매장직접-cubeQR"])


@router.get("/ping")
def qr_ping(ctx: dict = Depends(require_app("CUBEQR"))):
    """cubeQR 토큰 검증 확인용. 인증 성공 시 매장 식별자 echo.

    cubeQR 가 webCC 와 연결되었는지 헬스 체크할 때 호출.
    실제 로직은 없으므로 DB 연결도 잡지 않음 — 토큰 검증만.
    """
    return {
        "ok": True,
        "cc_id":   ctx["cc_id"],
        "h_id":    ctx["h_id"],
        "s_id":    ctx["s_id"],
        "shop_id": ctx["shop_id"],
        "app":     ctx["app"],
    }
