"""
naver/naver_auth.py — 네이버 스마트플레이스 연동(cubenp 게이트웨이) 인바운드 인증

목적:
  cubenp(:8200) 가 webCC 매출 조회 API 를 호출할 때 세션 로그인 없이
  공유키(X-Naver-Key 헤더)로 인증한다.
  shop_token_auth.py 의 무세션 Depends 패턴을 따르되, 매장 단위 토큰이
  아니라 게이트웨이 단일 공유키라서 DB 조회 없이 환경변수와 비교한다.

  헤더:
    X-Naver-Key : 공유키 (.env 의 WEBCC_NAVER_API_KEY 와 상수시간 비교)

  환경변수:
    WEBCC_NAVER_API_KEY   : 공유키. 미설정이면 엔드포인트 자체를 503 (fail-closed)
    WEBCC_NAVER_ALLOW_IPS : (선택) 허용 출발지 IP/CIDR 쉼표 구분. 비우면 IP 검사 안 함

  판정 순서:
    1) WEBCC_NAVER_API_KEY 미설정        → 503 (서비스 미구성)
    2) X-Naver-Key 헤더 없음/공백        → 401
    3) IP 허용목록 설정 + 불일치          → 403
    4) hmac.compare_digest 불일치        → 401

비고:
  - 키 값은 어떤 로그 레벨에서도 절대 남기지 않는다 (shop_token_auth 와 동일 원칙).
  - X-Real-IP 는 8000 포트에 직접 닿는 쪽에서 위조 가능하므로 IP 허용목록은
    방어 심층화용이고 실질 통제는 공유키다. cubenp 와 같은 장비면
    WEBCC_NAVER_ALLOW_IPS=127.0.0.1,::1 권장.
  - 키는 요청마다 os.getenv 로 읽는다 → .env 수정 후 재시작하면 반영되고
    모듈 캐시로 인한 혼선이 없다 (성능 영향 없음).
"""
from __future__ import annotations

import hmac
import ipaddress
import logging
import os

from fastapi import Header, HTTPException, Request

logger = logging.getLogger(__name__)

_ENV_KEY = "WEBCC_NAVER_API_KEY"
_ENV_ALLOW_IPS = "WEBCC_NAVER_ALLOW_IPS"

# 기동 시 1회 안내 (키 미설정이면 엔드포인트가 503 으로 동작함을 로그로 알림)
if not (os.getenv(_ENV_KEY) or "").strip():
    logger.warning(
        "[naver] %s 미설정 — /api/naver/bills 는 503(비활성) 으로 응답합니다.", _ENV_KEY
    )


def _client_ip(request: Request) -> str:
    """클라이언트 IP 판정. nginx 경유(X-Real-IP)와 직접 호출 모두 대응."""
    # 1) nginx 가 항상 세팅하는 X-Real-IP
    ip = (request.headers.get("x-real-ip") or "").strip()
    if ip:
        return ip
    # 2) X-Forwarded-For 첫 홉
    fwd = (request.headers.get("x-forwarded-for") or "").strip()
    if fwd:
        return fwd.split(",")[0].strip()
    # 3) 소켓 주소
    return request.client.host if request.client else ""


def _ip_allowed(ip: str, allow_raw: str) -> bool:
    """허용목록(IP 또는 CIDR, 쉼표 구분) 검사. 파싱 실패 항목은 무시(WARNING)."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        logger.warning("[naver] 출발지 IP 파싱 실패: %s", ip)
        return False
    for item in allow_raw.split(","):
        item = item.strip()
        if not item:
            continue
        try:
            if addr in ipaddress.ip_network(item, strict=False):
                return True
        except ValueError:
            logger.warning("[naver] %s 항목 파싱 실패(무시): %s", _ENV_ALLOW_IPS, item)
    return False


def verify_naver_key(
    request: Request,
    x_naver_key: str = Header(None, alias="X-Naver-Key", description="cubenp 공유키"),
) -> None:
    """X-Naver-Key 공유키 검증 Depends. 실패 시 HTTPException, 성공 시 None."""
    configured = (os.getenv(_ENV_KEY) or "").strip()
    if not configured:
        # fail-closed: 키가 없으면 인증이 성립하지 않으므로 통과시키지 않는다
        raise HTTPException(
            status_code=503, detail="네이버 매출 조회 API 가 비활성화되어 있습니다."
        )

    supplied = (x_naver_key or "").strip()
    if not supplied:
        raise HTTPException(status_code=401, detail="인증 헤더 누락")

    allow_raw = (os.getenv(_ENV_ALLOW_IPS) or "").strip()
    if allow_raw:
        ip = _client_ip(request)
        if not _ip_allowed(ip, allow_raw):
            logger.warning("[naver] 허용되지 않은 출발지: %s", ip)
            raise HTTPException(status_code=403, detail="허용되지 않은 출발지")

    # 상수시간 비교 — 키 값은 절대 로그에 남기지 않는다
    if not hmac.compare_digest(supplied, configured):
        logger.warning("[naver] 키 불일치: ip=%s", _client_ip(request))
        raise HTTPException(status_code=401, detail="유효하지 않은 키")

    return None
