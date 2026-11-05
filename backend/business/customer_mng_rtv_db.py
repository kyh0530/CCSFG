"""
customer_mng_rtv_db.py  –  고객 포인트 소멸 DB 모듈 (고객관리 > 고객 포인트 소멸)

PB 원본: w_customer_mng_rtv (ccCustomer.pbl) — 보이는 탭 '소멸 포인트' 1개 (탭2·3 PB 에서 숨김)
  (2026-10-20 사용자 결정: webCC CustomerPoints 대신 PB 그대로, docs/ccsfg-compare-customer.md)
DataWindow: d_customer_mng_rtv (h_id, s_id, shop_id, fm_dt, to_dt, year_ago_fm_dt, year_ago_to_dt) — PB SQL 그대로(pbdw), 화면은 PbGrid
  PB ue_retrieve: fm/to = 조회월 1일~말일, year_ago = 12개월 전 같은 달 1일~말일
  소멸 예정 P = 1년 전 같은 달 적립분 중 그 뒤 사용·소멸분을 빼고 남은 것 / 실 소멸 P = 조회월의 소멸 기록('$MINUS_PNT')

PB ue_setfilter (조회 결과 안에서 거름) — 이름·전화를 서버에서 가려 보내므로 화면이 아니라 **서버에서 원래 값으로 거른 뒤 가린다**:
  고객명·전화번호·고객ID: 포함('…' 대소문자 무시), 앞에 '!' 면 그 글자가 든 것 제외 / 전체·가입·탈퇴 / '가입일' 체크 시 가입일 기간
개인정보: 보이는 칸만 응답 + mask_utils.mask_customer_cols (가입 고객 분석과 같은 규칙).
"""

import calendar
from datetime import date, datetime, timedelta

import pyodbc

from mask_utils import mask_customer_cols
from pbdw import pbdw_db

DW = "d_customer_mng_rtv"


def _month_range(y: int, m: int):
    return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])


def _like(val, kw: str) -> bool:
    """PB: '!x' → NOT LIKE '%x%', 그 외 LIKE '%X%' (대문자)"""
    s = str(val or "").upper()
    if kw.startswith("!"):
        return kw[1:].upper() not in s
    return kw.upper() in s


def _as_date(v):
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    try:
        return datetime.fromisoformat(str(v)[:19]).date()
    except (TypeError, ValueError):
        return None


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, month: str,
               kw_nm: str, kw_tel: str, kw_id: str, live: str, join_fm: str, join_to: str, unmask: bool) -> dict:
    y, m = int(month[:4]), int(month[5:7])
    fm, to = _month_range(y, m)
    ya_y, ya_m = (y - 1, m)                                   # PB relativeMonth(조회월 1일, -12)
    ya_fm, ya_to = _month_range(ya_y, ya_m)
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm.isoformat(), "to_dt": to.isoformat(),
            "year_ago_fm_dt": ya_fm.isoformat(), "year_ago_to_dt": ya_to.isoformat()}
    raw = pbdw_db.retrieve(conn, DW, args, seek_shops=pbdw_db.seek_shops_for(conn, DW, h_id, s_id, shop_id))   # [2026-10-21] 고객 원장 매장 목록 IN

    jf = date.fromisoformat(join_fm) if join_fm else None
    jt = date.fromisoformat(join_to) if join_to else None
    keep = pbdw_db.visible_columns(DW)
    rows = []
    for r in raw:
        if kw_nm and not _like(r.get("customer_cs_nm"), kw_nm):
            continue
        if kw_tel and not _like(r.get("customer_cs_mst_tel"), kw_tel):
            continue
        if kw_id and not _like(r.get("customer_cs_id"), kw_id):
            continue
        if live in ("Y", "N") and (r.get("customer_live_yn") or "").strip() != live:
            continue
        if jf or jt:                                          # PB: 가입일 > 시작 and 가입일 < 끝 → 웹은 고른 날짜를 모두 포함
            d = _as_date(r.get("customer_cs_bsn_fm_dt"))
            if d is None or (jf and d < jf) or (jt and d > jt):
                continue
        rows.append(mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask))
    args.update({"month": month})
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}
