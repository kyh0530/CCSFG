"""모바일 출퇴근 - 라우터
SUSER 세션(role='SUSER_ATTEND')에서만 사용.
세션의 h_id/s_id/shop_id/suser_id를 신뢰 — 클라이언트 파라미터는 받지 않는다 (변조 방지).
"""
from typing import Optional

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from common_db import get_db
from suser_work.attend_db import check_in, check_out, fetch_today_status

router = APIRouter(prefix="/api/attend", tags=["출퇴근(모바일)"])


def _require_suser_session(request: Request) -> dict:
    """근태 전용 세션(role='SUSER_ATTEND')만 허용.
    일반 사용자 세션은 거부 — 출퇴근 API는 직원 본인만 사용.
    """
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if session.get("role") != "SUSER_ATTEND":
        raise HTTPException(status_code=403, detail="근태 전용 계정만 출퇴근할 수 있습니다.")
    # 필수 필드 검증
    for k in ("h_id", "s_id", "shop_id", "suser_id"):
        if not session.get(k):
            raise HTTPException(status_code=400, detail=f"세션에 {k}가 없습니다. 다시 로그인하세요.")
    return session


class AttendPunch(BaseModel):
    lat: float
    lng: float
    accuracy: Optional[int] = 0   # GPS 정확도(m). 0이면 모름
    dev_id: Optional[str] = ""    # 기기 고유번호(UUID). 폰 저장소에 보관된 값 — 기기 식별용
    # 구버전 앱이 보내는 device(지문해시)는 pydantic이 무시한다. 기기 식별은 dev_id만 사용.


def _client_ip(request: Request) -> str:
    # nginx proxy 헤더 우선
    xff = request.headers.get("x-forwarded-for") or ""
    if xff:
        return xff.split(",")[0].strip()[:45]
    return (request.client.host if request.client else "")[:45]


@router.get("/today")
def today_status(request: Request,
                 conn: pyodbc.Connection = Depends(get_db)):
    """오늘 출퇴근 상태 조회 — 버튼 토글용."""
    session = _require_suser_session(request)
    try:
        return fetch_today_status(
            conn,
            h_id=session["h_id"], s_id=session["s_id"],
            shop_id=session["shop_id"], suser_id=session["suser_id"],
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상태 조회 오류: {e}") from e


@router.post("/in")
def attend_in(payload: AttendPunch, request: Request,
              conn: pyodbc.Connection = Depends(get_db)):
    """출근. GPS 거리 검증 후 SUSER_WORK INSERT."""
    session = _require_suser_session(request)
    if payload.lat is None or payload.lng is None:
        raise HTTPException(status_code=400, detail="위치 정보가 없습니다.")
    try:
        return check_in(
            conn,
            h_id=session["h_id"], s_id=session["s_id"],
            shop_id=session["shop_id"], suser_id=session["suser_id"],
            lat=float(payload.lat), lng=float(payload.lng),
            accuracy=int(payload.accuracy or 0),
            dev_id=(payload.dev_id or "")[:40],
            ip=_client_ip(request),
        )
    except ValueError as e:
        # 거리 초과·중복 출근 등 비즈니스 거부 사유
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"출근 처리 오류: {e}") from e


@router.post("/out")
def attend_out(payload: AttendPunch, request: Request,
               conn: pyodbc.Connection = Depends(get_db)):
    """퇴근. GPS 거리 검증 후 SUSER_WORK UPDATE."""
    session = _require_suser_session(request)
    if payload.lat is None or payload.lng is None:
        raise HTTPException(status_code=400, detail="위치 정보가 없습니다.")
    try:
        return check_out(
            conn,
            h_id=session["h_id"], s_id=session["s_id"],
            shop_id=session["shop_id"], suser_id=session["suser_id"],
            lat=float(payload.lat), lng=float(payload.lng),
            accuracy=int(payload.accuracy or 0),
            dev_id=(payload.dev_id or "")[:40],
            ip=_client_ip(request),
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"퇴근 처리 오류: {e}") from e
