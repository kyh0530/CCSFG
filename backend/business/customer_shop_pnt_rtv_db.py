"""
customer_shop_pnt_rtv_db.py  –  매장 포인트 현황 DB 모듈 (고객관리 > 매장 포인트 현황)

PB 원본: w_customer_shop_pnt_rtv (ccCustomer.pbl) — 조회 전용 4탭 (ue_save 없음)
  탭1 '고객별 포인트 합산'     d_bsn_cs_pnt_shop_rtv           (h, s, shop)          — 포인트가 있는 고객의 총 적립·사용·유효 (기간 없음)
  탭2 '매장별 포인트 합산'     d_bsn_cs_pnt_shop_term_rtv      (h, s, shop, fm, to)  — 기간 적립 기록 매장별 합계 ('고객수' = 기록 줄 수, PB 그대로)
  탭3 '포인트 건별 내역'       d_bsn_cs_pnt_shop_term_list_rtv (h, s, shop, fm, to)  — 기간 적립 기록 한 줄씩 + 고객명 검색
  탭4 '매장 고객별 합산 내역'  d_bsn_cs_pnt_shop_sum_rtv       (h, s, shop, fm, to)  — 매장·고객별 합계 + 결제 카드 수·상품권 수, 6개월(184일) 넘는 기간 불가
  PB ue_retrieve: 브랜드 비우면 s_id '' (본사 전체)
PB SQL 그대로 실행(pbdw), 화면은 PbGrid.

PB ue_filter (결과 안 거르기) — 이름을 가려 보내므로 서버에서 원래 값으로 거른 뒤 가린다:
  탭3 고객명 포함 / 탭4 고객ID 같음 · 고객명 포함 · 결제 카드 수·매출액·적립P·사용P 는 '>3' '<1000' '5'(같음)
개인정보: 보이는 칸만 + mask_customer_cols (가입 고객 분석과 같은 규칙). 카드 번호는 멤버십 카드번호라 그대로(mask_utils 규칙).

DB 부하:
  탭1~3 CUSTOMER·CUSTOMER_ENTRY Seek (docs/tools/pbdw_check.py), PB SQL 그대로.
  탭4 카드 수 하위 쿼리(BSN_MST·BSN_CRG)는 원본이 'bm.h_id = :h_id' 와 기간만 걸어 본사 전체 매장의 결제를 훑는다
    → OVERRIDE_SQL 로 하위 쿼리에 브랜드·매장 조건(bm.s_id = :s_id, bm.shop_id IN 매장 목록)을 더한다.
      결과 동일: 바깥 CUSTOMER_ENTRY 가 같은 브랜드·매장으로 걸러져 있고 하위 쿼리는 (h, s, shop, cs) 로 이어 붙기만 한다.
    브랜드를 비우면 브랜드별로 나눠 조회(common_db.brand_ids_for_seek) — 화면이 PB sort 로 다시 정렬한다.
"""

import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from mask_utils import mask_customer_cols
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = {1: "d_bsn_cs_pnt_shop_rtv", 2: "d_bsn_cs_pnt_shop_term_rtv", 3: "d_bsn_cs_pnt_shop_term_list_rtv",
      4: "d_bsn_cs_pnt_shop_sum_rtv"}
MAX_DAYS = 184   # PB: DaysAfter(fm, to) > 184 → '기간 설정은 6개월 이상 할 수 없습니다.'

# 탭4 하위 쿼리에 브랜드·매장 조건 추가 (매장 CASE 는 retrieve(seek_shops=) 가 IN 목록으로 바꾼다)
_SUB_FROM = "and bm.h_id = :h_id"
_SUB_TO = ("and bm.h_id = :h_id and bm.s_id = :s_id"
           " and bm.shop_id = CASE :shop_id WHEN 'ALL' THEN bm.shop_id ELSE :shop_id END")
_sql4 = load_spec(DW[4])["retrieve"]
assert _sql4.count(_SUB_FROM) == 1, "d_bsn_cs_pnt_shop_sum_rtv: 하위 쿼리 조건을 찾지 못함 — PB 원본이 바뀌었는지 확인"
pbdw_db.OVERRIDE_SQL[DW[4]] = _sql4.replace(_SUB_FROM, _SUB_TO)

# 탭4 숫자 거르기 칸 (PB sle_3~6)
NUM_KEYS = {"card": "card_cnt", "amt": "customer_entry_cse_amt", "add": "customer_entry_cse_add_pnt",
            "use": "customer_entry_cse_use_pnt"}


def parse_num_cond(text: str):
    """PB: 앞 글자 '>' / '<' 면 크다·작다, 아니면 같다 → (연산, 숫자). 숫자가 아니면 ValueError"""
    t = (text or "").strip()
    if not t:
        return None
    op = t[0] if t[0] in "<>" else "="
    v = float((t[1:] if op != "=" else t).replace(",", "").strip())
    return op, v


def _num_ok(val, cond) -> bool:
    if cond is None:
        return True
    try:
        x = float(val or 0)
    except (TypeError, ValueError):
        return False
    op, v = cond
    return x > v if op == ">" else x < v if op == "<" else x == v


def _has(val, kw: str) -> bool:
    return kw.upper() in str(val or "").strip().upper()


def fetch_tab(conn: pyodbc.Connection, tab: int, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str,
              kw_nm: str, kw_id: str, num: dict, unmask: bool) -> dict:
    """num: {'card'|'amt'|'add'|'use': (연산, 숫자)} — 탭4 거르기"""
    dw = DW[tab]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id}
    if tab != 1:
        args.update({"fm_dt": fm_dt, "to_dt": to_dt})
    if tab == 4:
        raw = []
        for sid in brand_ids_for_seek(conn, h_id, s_id):
            ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
            if ids:
                raw += pbdw_db.retrieve(conn, dw, {**args, "s_id": sid}, seek_shops=ids)
    else:
        raw = pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))   # [2026-10-21] 고객 원장 매장 목록 IN
    keep = pbdw_db.visible_columns(dw)
    rows = []
    for r in raw:
        if tab == 3 and kw_nm and not _has(r.get("cs_nm"), kw_nm):
            continue
        if tab == 4:
            if kw_id and str(r.get("customer_cs_id") or "").strip().upper() != kw_id.upper():
                continue
            if kw_nm and not _has(r.get("cs_nm"), kw_nm):
                continue
            if not all(_num_ok(r.get(NUM_KEYS[k]), c) for k, c in num.items()):
                continue
        rows.append(mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask))
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}
