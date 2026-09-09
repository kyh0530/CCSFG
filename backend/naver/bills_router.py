"""
naver/bills_router.py — 네이버 스마트플레이스 매출 조회 API (cubenp 게이트웨이 전용)

POST /api/naver/bills  (X-Naver-Key 헤더 인증, 무세션)

  webCC → 네이버 직접 전송이 아니다. cubenp 가 이 API 로 CC 서버 매출을
  읽어간 뒤 네이버(POST /v1/places/{placeId}/bills)로 보낸다. webCC 는 조회만.

  요청/응답 규격: H:\\WORK\\naver\\작업\\webCC_매출조회_개발문서.md v2.5
  응답 필드명은 네이버 규격 그대로 — 바꾸면 안 된다 (§0).
  열거값은 Literal 로 고정 — 규격 밖 값이 만들어지면 응답 전에 검증 오류로 잡힌다
  (네이버에 잘못된 열거값을 보내면 400 + 재전송 금지 → 매출 유실이라 사전 차단).
"""
from __future__ import annotations

import logging
import os
import time
from datetime import datetime, timedelta
from typing import List, Literal, Optional

import pyodbc
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from typing_extensions import Annotated

from common_db import get_pool_conn
from naver.naver_auth import verify_naver_key
from naver.bills_db import fetch_bills, parse_cursor

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/naver", tags=["네이버 스마트플레이스 매출연동"])

# 요청 한도 (환경변수로 조정 가능)
_MAX_SHOPS = int(os.getenv("WEBCC_NAVER_MAX_SHOPS", "500") or 500)
_MAX_BSN_DAYS = int(os.getenv("WEBCC_NAVER_MAX_BSN_DAYS", "7") or 7)   # cubenp 는 3일 사용


# ══════════════════════════════ 요청 모델 (§4) ══════════════════════════════

class ShopKey(BaseModel):
    """조회 대상 매장 — shop_id 만으로는 유일하지 않아 세 값 모두 필수(§8)."""
    hId: str
    sId: str
    shopId: str


class BillsRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    svrKd: str                       # 조회할 CC 서버 (CC1/CC2/CCG/CCHM ...)
    businessDateFrom: str            # YYYYMMDD — bsn_dt 범위 (인덱스 탐색)
    businessDateTo: str              # YYYYMMDD
    # YYYYMMDDHHMMSS — B_TRN_DT 필터. 'from' 은 파이썬 예약어라 Annotated alias 사용
    from_: Annotated[str, Field(alias="from")]
    to: str                          # YYYYMMDDHHMMSS
    shops: List[ShopKey]
    after: Optional[str] = None      # 커서. 없으면 처음부터
    limit: int = 200                 # 기본 200, 최대 500


# ══════════════════════════════ 응답 모델 (§5) ══════════════════════════════
# 필드명은 네이버 규격 그대로. response_model 이 스키마 밖 필드를 자동 차단
# (개인정보 2차 방어선). None 필드도 명시적으로 내려간다(§5 예시와 동일).

class NvDiscount(BaseModel):
    discountType: Literal["COUPON", "PRICE"]
    discountAmount: int
    discountPercentage: Optional[float] = None
    couponId: Optional[str] = None
    couponName: Optional[str] = None


class NvMenuOption(BaseModel):
    menuOptionId: str
    menuOptionName: str
    count: int
    price: int
    normalPrice: Optional[int] = None
    totalPrice: int


class NvOrderMenu(BaseModel):
    menuId: str
    menuName: str
    menuCategoryId: Optional[str] = None
    menuCategoryName: Optional[str] = None
    count: int
    price: int
    normalPrice: Optional[int] = None
    paidAmount: int
    refundAmount: Optional[int] = None
    menuOptions: List[NvMenuOption]
    menuDiscounts: List[NvDiscount]


class NvPayment(BaseModel):
    paymentId: str
    originalPaymentId: Optional[str] = None
    status: Literal["PAID", "REFUNDED"]
    paymentDateTime: Optional[str] = None
    paidAmount: int
    refundAmount: Optional[int] = None
    paymentMethodType: Optional[Literal["CASH", "CARD", "DIGITAL_WALLET", "GIFT_VOUCHER", "OTHER"]] = None


class NvBillItem(BaseModel):
    shopId: str
    billId: str
    originalBillId: Optional[str] = None
    type: Literal["PURCHASE", "REFUND"]
    orderType: Literal["FNB_DINE_IN", "FNB_TAKEOUT", "FNB_DELIVERY"]
    billDateTime: str
    initOrderDateTime: Optional[str] = None
    businessDate: str
    discountAmount: int
    paidAmount: int
    refundAmount: Optional[int] = None
    billDiscounts: List[NvDiscount]
    orderMenus: List[NvOrderMenu]
    payments: List[NvPayment]


class BillsResponse(BaseModel):
    items: List[NvBillItem]
    next: Optional[str] = None


# ══════════════════════════════ 검증 헬퍼 ══════════════════════════════

def _bad(msg: str) -> HTTPException:
    return HTTPException(status_code=400, detail=msg)


def _parse_date8(name: str, v: str) -> datetime:
    v = (v or "").strip()
    if len(v) != 8 or not v.isdigit():
        raise _bad(f"{name} 은 YYYYMMDD 8자리여야 합니다.")
    try:
        return datetime.strptime(v, "%Y%m%d")
    except ValueError:
        raise _bad(f"{name} 이 유효한 날짜가 아닙니다: {v}")


def _parse_dt14(name: str, v: str) -> datetime:
    v = (v or "").strip()
    if len(v) != 14 or not v.isdigit():
        raise _bad(f"{name} 은 YYYYMMDDHHMMSS 14자리여야 합니다.")
    try:
        return datetime.strptime(v, "%Y%m%d%H%M%S")
    except ValueError:
        raise _bad(f"{name} 이 유효한 일시가 아닙니다: {v}")


def _allowed_svr_kds() -> set:
    """조회 가능한 CC 서버 목록 — .env 의 WEBCC_CENTER_IDS 기준."""
    raw = os.getenv("WEBCC_CENTER_IDS", "") or ""
    return {x.strip().upper() for x in raw.split(",") if x.strip()}


def _validate_shops(shops: List[ShopKey]) -> List[dict]:
    """매장 목록 검증 + (hId,sId,shopId) 정렬·중복 제거."""
    if not shops:
        raise _bad("shops 가 비어 있습니다.")
    if len(shops) > _MAX_SHOPS:
        raise _bad(f"shops 는 최대 {_MAX_SHOPS}개입니다. svrKd 안에서 분할 호출하세요.")
    seen, out = set(), []
    for x in shops:
        h, s, sp = (x.hId or "").strip(), (x.sId or "").strip(), (x.shopId or "").strip()
        if not (h and s and sp):
            raise _bad("shops 항목은 hId·sId·shopId 세 값이 모두 필요합니다.")
        if "/" in (h + s + sp):
            raise _bad("hId·sId·shopId 에는 '/' 를 쓸 수 없습니다.")
        k = (h, s, sp)
        if k in seen:
            continue
        seen.add(k)
        out.append({"hId": h, "sId": s, "shopId": sp})
    out.sort(key=lambda d: (d["hId"], d["sId"], d["shopId"]))   # 커서 페이징 정렬 기준
    return out


# ══════════════════════════════ 엔드포인트 ══════════════════════════════

@router.post("/bills", response_model=BillsResponse)
def post_bills(
    body: BillsRequest,
    _auth: None = Depends(verify_naver_key),
):
    """CC 서버 매출을 네이버 규격으로 조회 (조회 전용 — 어떤 쓰기도 없음)."""
    # ── 파라미터 검증 ──
    svr_kd = (body.svrKd or "").strip().upper()
    allowed = _allowed_svr_kds()
    if not svr_kd or svr_kd not in allowed:
        raise _bad(f"알 수 없는 svrKd: {body.svrKd}")

    bsn_fm_d = _parse_date8("businessDateFrom", body.businessDateFrom)
    bsn_to_d = _parse_date8("businessDateTo", body.businessDateTo)
    if bsn_fm_d > bsn_to_d:
        raise _bad("businessDateFrom 이 businessDateTo 보다 큽니다.")
    if (bsn_to_d - bsn_fm_d).days + 1 > _MAX_BSN_DAYS:
        raise _bad(f"businessDate 범위는 최대 {_MAX_BSN_DAYS}일입니다.")

    trn_fm_d = _parse_dt14("from", body.from_)
    trn_to_d = _parse_dt14("to", body.to)
    if trn_fm_d > trn_to_d:
        raise _bad("from 이 to 보다 큽니다.")

    if not (1 <= body.limit <= 500):
        raise _bad("limit 은 1~500 입니다.")

    shops = _validate_shops(body.shops)

    after = None
    if body.after and body.after.strip():
        try:
            after = parse_cursor(body.after, shops)
        except ValueError as e:
            raise _bad(f"after 커서 오류: {e}")

    # ── 조회 (svrKd 풀에서 빌리고 자동 반납·rollback — 조회 전용 보장) ──
    started = time.perf_counter()
    try:
        with get_pool_conn(svr_kd) as conn:
            result = fetch_bills(
                conn,
                shops=shops,
                bsn_fm=bsn_fm_d.strftime("%Y-%m-%d"),
                bsn_to_excl=(bsn_to_d + timedelta(days=1)).strftime("%Y-%m-%d"),
                trn_fm=trn_fm_d.strftime("%Y-%m-%d %H:%M:%S"),
                trn_to_excl=trn_to_d.strftime("%Y-%m-%d %H:%M:%S"),
                after=after,
                limit=body.limit,
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[naver] bills 조회 실패 svrKd=%s", svr_kd)
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e

    # 추적 로그 — "이 매출이 언제 cubenp 로 나갔나" 를 파일 로그로 되짚는 용도 (DB 무변경)
    items = result["items"]
    logger.info(
        "[naver] bills svrKd=%s shops=%d bsn=%s~%s trn=%s~%s limit=%d after=%s "
        "returned=%d first=%s last=%s next=%s 소요=%dms",
        svr_kd, len(shops), body.businessDateFrom, body.businessDateTo,
        body.from_, body.to, body.limit, "Y" if after else "N",
        len(items),
        items[0]["billId"] if items else "-",
        items[-1]["billId"] if items else "-",
        result["next"] or "-",
        int((time.perf_counter() - started) * 1000),
    )
    return result
